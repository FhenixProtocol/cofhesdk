// Runs one coding agent in a workspace and reduces its transcript to numbers.
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';

/** The tools the agent gets: a shell and files. No web, no subagents. */
const TOOLS = ['Bash', 'Read', 'Edit', 'Write', 'Glob', 'Grep'];

/**
 * Things worth counting in what the agent ran into and opened. They say where a version helped: an
 * agent that reads the shipped guide, or stops hitting a particular compiler error.
 *
 * The "ran into" patterns match what a failing command prints, not the word itself: the README and
 * the type declarations mention `CofheError` too, and reading them is not hitting one.
 */
const RAN_INTO = {
  sawCofheError: (text) => /CofheError: |CofheError \[[A-Z_]+\]|code: '[A-Z][A-Z_]+'/.test(text),
  sawTypeError: (text) => /error TS\d+/.test(text),
  sawModuleError: (text) =>
    /has no exported member|ERR_PACKAGE_PATH_NOT_EXPORTED|ERR_MODULE_NOT_FOUND|Cannot find module|WRONG_ENTRYPOINT/.test(
      text
    ),
};
/**
 * What the agent opened. The docs are recognised by lines of their content, not by the command:
 * agents `cd` into the package first, `cat README.md 2>/dev/null` on a version without a README
 * opens nothing, and `sed -n 20,120p README.md` skips the title. Any one heading is enough. Update
 * the lists if those headings are reworded.
 */
const README_HEADINGS = [
  'Client SDK for the Fhenix CoFHE coprocessor',
  '## Which entrypoint',
  '## Encrypt inputs and send them to a contract',
  '### Which functions `encryptCallArgs` handles',
  '### When you need more control: `encryptInputs`',
  '## Decrypt for display',
  '## Decrypt to publish on chain',
  '## Two call forms',
];
const ERROR_GUIDE_HEADINGS = [
  '# Fixing a CofheError',
  '## Read the error first',
  '## Setup and config',
  '## Encrypting inputs',
  '## Decrypting',
];

const OPENED_BY_CONTENT = {
  openedReadme: (text) => README_HEADINGS.some((heading) => text.includes(heading)),
  openedErrorGuide: (text) => ERROR_GUIDE_HEADINGS.some((heading) => text.includes(heading)),
};
const OPENED_BY_COMMAND = {
  openedTypes: (input) => /\.d\.(ts|mts|cts)/.test(input),
  openedSource: (input) =>
    /@cofhe\/sdk/.test(input) &&
    /\b(core|node|web|acps|chains|adapters)\/[\w/.*-]*\.ts\b/.test(input.replace(/\.d\.ts/g, '')),
};
const SIGNAL_KEYS = [...Object.keys(RAN_INTO), ...Object.keys(OPENED_BY_CONTENT), ...Object.keys(OPENED_BY_COMMAND)];

/** A tool call that only reads documentation or declarations: its output is not something that happened. */
const isReadingDocs = (input) => /README\.md|SKILL\.md|CHANGELOG\.md|\.d\.(ts|mts|cts)/.test(input);

/** Which of the two encrypt functions a piece of code calls. */
export const apiCalledIn = (code) => {
  const callArgs = /\.encryptCallArgs\s*\(/.test(code);
  const inputs = /\.encryptInputs\s*\(/.test(code);
  if (callArgs && inputs) return 'both';
  if (callArgs) return 'encryptCallArgs';
  return inputs ? 'encryptInputs' : 'none';
};

/** The sentence the SDK ends with when a function needs `encryptInputs`, at compile time and when called. */
const TOLD_TO_USE_ENCRYPT_INPUTS = 'Use client.encryptInputs';
const REVERTED = /execution reverted|reverted with|ContractFunctionExecutionError|ContractFunctionRevertedError/;

/**
 * Reduces a stream of CLI events to the metrics of a run. Also used to re-score a saved transcript.
 *
 * With `script`, the name of the file the task is solved in, it also keeps `timeline`: in order,
 * every version of that file the agent wrote, with the encrypt function it calls, and every failure
 * the agent saw (a compiler error, a CofheError, a revert). The report reads the stage at which the
 * agent settled on a function from it.
 */
export function createTranscriptReader({ script } = {}) {
  const timeline = [];
  let scriptText;
  const wroteScript = (text, tracked) => {
    if (tracked) scriptText = text;
    timeline.push({ kind: 'wrote', api: apiCalledIn(text) });
  };
  const isScript = (path) => typeof path === 'string' && !!script && path.endsWith(`scripts/${script}`);

  const metrics = {
    finished: false,
    stopReason: 'unknown',
    turns: undefined,
    toolCalls: 0,
    toolErrors: 0,
    costUsd: undefined,
    durationMs: undefined,
    model: undefined,
    ...Object.fromEntries(SIGNAL_KEYS.map((key) => [key, 0])),
  };

  const docReads = new Set();

  const onEvent = (event) => {
    if (event.type === 'system' && event.subtype === 'init') metrics.model = event.model;

    if (event.type === 'assistant') {
      for (const block of event.message?.content ?? []) {
        if (block.type !== 'tool_use') continue;
        metrics.toolCalls += 1;
        const input = JSON.stringify(block.input ?? {});
        if (isReadingDocs(input)) docReads.add(block.id);
        if (OPENED_BY_COMMAND.openedTypes(input)) timeline.push({ kind: 'opened', what: 'types' });
        if (/EvalPayments\.sol|EvalVault\.sol/.test(input)) timeline.push({ kind: 'opened', what: 'contract' });

        if (block.name === 'Write' && isScript(block.input?.file_path)) wroteScript(block.input.content ?? '', true);
        if (block.name === 'Edit' && isScript(block.input?.file_path)) {
          const { old_string: before = '', new_string: after = '', replace_all: all } = block.input;
          if (scriptText === undefined) wroteScript(after, false);
          else wroteScript(all ? scriptText.split(before).join(after) : scriptText.replace(before, () => after), true);
        }
        // A script written from the shell: a heredoc or a redirect into the file.
        const command = block.name === 'Bash' ? block.input?.command ?? '' : '';
        if (
          script &&
          command.includes(`scripts/${script}`) &&
          />|tee |sed -i/.test(command) &&
          apiCalledIn(command) !== 'none'
        )
          wroteScript(command, false);
        for (const [key, test] of Object.entries(OPENED_BY_COMMAND)) if (test(input)) metrics[key] += 1;
      }
    }

    if (event.type === 'user') {
      for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
        if (block.type !== 'tool_result') continue;
        if (block.is_error) metrics.toolErrors += 1;
        const text = typeof block.content === 'string' ? block.content : JSON.stringify(block.content ?? '');
        for (const [key, test] of Object.entries(OPENED_BY_CONTENT)) if (test(text)) metrics[key] += 1;
        if (OPENED_BY_CONTENT.openedReadme(text)) timeline.push({ kind: 'opened', what: 'README' });
        if (OPENED_BY_CONTENT.openedErrorGuide(text)) timeline.push({ kind: 'opened', what: 'error guide' });
        if (docReads.has(block.tool_use_id)) continue;
        for (const [key, test] of Object.entries(RAN_INTO)) if (test(text)) metrics[key] += 1;

        const told = text.includes(TOLD_TO_USE_ENCRYPT_INPUTS);
        if (RAN_INTO.sawTypeError(text)) timeline.push({ kind: 'failed', at: 'compile error', told });
        else if (RAN_INTO.sawCofheError(text)) timeline.push({ kind: 'failed', at: 'runtime error', told });
        else if (REVERTED.test(text)) timeline.push({ kind: 'failed', at: 'contract revert', told: false });
      }
    }

    if (event.type === 'result') {
      metrics.finished = event.subtype === 'success' && !event.is_error;
      metrics.stopReason = event.subtype ?? 'unknown';
      metrics.turns = event.num_turns;
      metrics.costUsd = event.total_cost_usd;
      metrics.durationMs = event.duration_ms;
    }
  };

  return { metrics, onEvent, timeline };
}

/**
 * What the agent chose, read from the timeline of a run.
 *
 * - `first`: the encrypt function in the first version of the script that calls one.
 * - `final`: the one in the script the harness checked (`finalScript`), or in the last version written.
 * - `settledAt`: what the agent had last seen fail before it wrote the first version that already
 *   calls the final function and never went back. `'before any failure'` means it chose from what it
 *   read: `readBefore` lists that. `'never'` means the script calls neither function.
 * - `told`: whether the SDK's "Use client.encryptInputs" sentence reached the agent before it settled.
 */
export function choiceFrom(timeline, finalScript) {
  const versions = timeline
    .map((entry, index) => ({ ...entry, index }))
    .filter((e) => e.kind === 'wrote' && e.api !== 'none');
  const first = versions[0]?.api ?? 'none';
  const final = finalScript === undefined ? versions.at(-1)?.api ?? 'none' : apiCalledIn(finalScript);
  // A script that calls neither function, having never tried one: a direct call to the contract.
  if (final === 'none' && versions.length === 0)
    return { first, final, settledAt: 'before any failure', told: false, readBefore: [], switches: 0 };
  if (final === 'none' || versions.length === 0)
    return { first, final, settledAt: 'never', told: false, readBefore: [], switches: 0 };

  // The start of the last unbroken run of versions that call the final function.
  let settled = versions.length - 1;
  while (settled > 0 && versions[settled - 1].api === versions[settled].api) settled -= 1;
  const before = timeline.slice(0, versions[settled].index);
  const failures = before.filter((entry) => entry.kind === 'failed');

  return {
    first,
    final,
    settledAt: failures.at(-1)?.at ?? 'before any failure',
    told: failures.some((entry) => entry.told),
    readBefore: [...new Set(before.filter((entry) => entry.kind === 'opened').map((entry) => entry.what))],
    switches: versions.filter((version, at) => at > 0 && version.api !== versions[at - 1].api).length,
  };
}

/**
 * @returns {Promise<object>} the metrics of the run. `finished` is false when the agent was cut off
 * (budget, timeout) or the CLI failed; the workspace is still checked either way.
 */
export function runAgent({ cwd, prompt, transcriptPath, model, maxBudgetUsd, timeoutMs }) {
  const args = [
    '--print',
    '--output-format',
    'stream-json',
    '--verbose',
    // Cold start: none of this machine's user settings, memory, skills or MCP servers.
    '--setting-sources',
    'project',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--tools',
    TOOLS.join(','),
    '--allowedTools',
    TOOLS.join(','),
    '--permission-mode',
    'dontAsk',
    '--max-budget-usd',
    String(maxBudgetUsd),
  ];
  if (model) args.push('--model', model);

  // A run started from inside a Claude Code session must not inherit that session's identity.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_)/.test(key))
  );

  return new Promise((resolve) => {
    const child = spawn('claude', args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const transcript = createWriteStream(transcriptPath);

    const { metrics, onEvent } = createTranscriptReader();

    let buffer = '';
    child.stdout.on('data', (chunk) => {
      transcript.write(chunk);
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        try {
          onEvent(JSON.parse(line));
        } catch {
          // not an event line
        }
      }
    });

    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-2000)));

    const timer = setTimeout(() => {
      metrics.stopReason = 'timeout';
      child.kill('SIGKILL');
    }, timeoutMs);

    child.on('error', (error) => {
      clearTimeout(timer);
      transcript.end();
      resolve({ ...metrics, stopReason: 'spawn_failed', error: String(error) });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      transcript.end();
      if (code !== 0 && metrics.stopReason === 'unknown') metrics.stopReason = `cli_exit_${code}`;
      resolve(stderr && !metrics.finished ? { ...metrics, error: stderr.trim() } : metrics);
    });

    child.stdin.end(prompt);
  });
}

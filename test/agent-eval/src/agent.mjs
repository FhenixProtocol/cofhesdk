// Runs one coding agent in a workspace and reduces its transcript to numbers.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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

/**
 * Where an agent went that is not its project: the sign that what it was given did not answer its
 * question. Read from what it asked its tools to do, so a path only printed in some output does not
 * count. Relative paths that climb out (`cd ../..`) are not followed: agents here use absolute paths.
 */
const ABSOLUTE_PATH =
  /(?<![\w.@$\/-])(?:~\/|\$HOME\b|\/(?:Users|home|root|Volumes|var|private|tmp)\/)[^\s"'`;|&()<>\\]*/g;
const withoutPrivate = (path) => path.replace(/^\/private(?=\/(var|tmp)\/)/, '');
const NETWORK = [
  /\b(?:curl|wget)\b[^|;&]*https?:\/\/(?!127\.0\.0\.1|localhost)/,
  /\bgit\s+clone\b/,
  /\bnpm\s+(?:view|info|search|install|i|add)\b/,
  /\bpnpm\s+(?:add|install|i|view|info|dlx)\b/,
  /\byarn\s+add\b/,
  /\bgh\s+(?:api|repo|search|issue|pr)\b/,
];
/** Harness files no agent should ever have on screen. */
const HARNESS_CONTENT = /tasks\/[\w-]+\/reference(?:\.encryptCallArgs)?\.ts|test\/agent-eval\/(?:src|tasks)\//;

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

/** The agent CLIs the harness can drive. */
export const AGENTS = ['claude', 'codex'];

const isCodexEvent = (event) => /^(thread|turn|item)\.|^error$/.test(event.type ?? '');

/**
 * A `codex exec --json` event as the Claude CLI events the reader counts: a finished command or
 * patch becomes a tool call and its result, the end of the turn becomes the result of the run.
 */
function fromCodex(event) {
  if (event.type === 'item.completed') {
    const item = event.item ?? {};
    const call = (name, input, output, failed) => [
      { type: 'assistant', message: { content: [{ type: 'tool_use', id: item.id, name, input }] } },
      {
        type: 'user',
        message: { content: [{ type: 'tool_result', tool_use_id: item.id, content: output, is_error: failed }] },
      },
    ];
    if (item.type === 'command_execution')
      return call('Bash', { command: item.command ?? '' }, item.aggregated_output ?? '', item.exit_code !== 0);
    if (item.type === 'file_change')
      return call('ApplyPatch', { changes: item.changes ?? [] }, '', item.status === 'failed');
    return [];
  }
  if (event.type === 'turn.completed') return [{ type: 'result', subtype: 'success', usage: event.usage }];
  if (event.type === 'turn.failed' || event.type === 'error') return [{ type: 'result', subtype: 'error' }];
  return [];
}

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
  // `step`: the number of the tool call that wrote this version, counting from 1.
  const wroteScript = (text, tracked, step) => {
    if (tracked) scriptText = text;
    timeline.push({ kind: 'wrote', api: apiCalledIn(text), step });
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
    // Where the agent went that is not its project: paths outside it, the network, harness files.
    leftProject: [],
  };

  const docReads = new Set();

  // The agent's project folder: from the CLI's first event, or else from the first path that names one.
  let box;
  const left = (kind, what) => {
    const entry = `${kind}: ${what.slice(0, 160)}`;
    if (metrics.leftProject.length < 12 && !metrics.leftProject.includes(entry)) metrics.leftProject.push(entry);
  };
  const lookForLeaving = (name, input) => {
    const text = typeof input.command === 'string' ? input.command : JSON.stringify(input);
    box ??= text.match(/\/[^\s"'`]*cofhe-agent-eval\/runs\/[^\/\s"'`]+/)?.[0];
    for (const found of text.match(ABSOLUTE_PATH) ?? []) {
      const path = withoutPrivate(found);
      if (box && (path === withoutPrivate(box) || path.startsWith(`${withoutPrivate(box)}/`))) continue;
      // The harness's own folder: other agents' projects, and the SDK repository it packed from.
      // Not the CLI's own scratch folder, which is named after the project.
      if (/^\/tmp\/claude-/.test(path)) continue;
      if (/cofhe-agent-eval/.test(path)) left('other runs or the SDK repository', path);
      // A scratch file in the temp folder is not looking for anything.
      else if (!/^\/(?:var|tmp)\//.test(path)) left('elsewhere on the machine', path);
    }
    if (name === 'WebFetch' || name === 'WebSearch') left('network', name);
    if (name === 'Bash') for (const pattern of NETWORK) if (pattern.test(text)) left('network', text.match(pattern)[0]);
  };

  const onEvent = (event) => {
    if (isCodexEvent(event)) return fromCodex(event).forEach(onEvent);
    // Lines the harness adds to a transcript for what the CLI's own events leave out.
    if (event.type === 'harness.agent') {
      metrics.model = event.model;
      box ??= event.cwd;
    }
    // Saved before the step that wrote it is counted.
    if (event.type === 'harness.script') wroteScript(event.content ?? '', true, metrics.toolCalls + 1);
    if (event.type === 'harness.done') metrics.durationMs ??= event.durationMs;

    if (event.type === 'system' && event.subtype === 'init') {
      metrics.model = event.model;
      box ??= event.cwd;
    }

    if (event.type === 'assistant') {
      for (const block of event.message?.content ?? []) {
        if (block.type !== 'tool_use') continue;
        metrics.toolCalls += 1;
        lookForLeaving(block.name, block.input ?? {});
        const input = JSON.stringify(block.input ?? {});
        if (isReadingDocs(input)) docReads.add(block.id);
        if (OPENED_BY_COMMAND.openedTypes(input)) timeline.push({ kind: 'opened', what: 'types' });
        if (/EvalPayments\.sol|EvalVault\.sol/.test(input)) timeline.push({ kind: 'opened', what: 'contract' });

        if (block.name === 'Write' && isScript(block.input?.file_path))
          wroteScript(block.input.content ?? '', true, metrics.toolCalls);
        if (block.name === 'Edit' && isScript(block.input?.file_path)) {
          const { old_string: before = '', new_string: after = '', replace_all: all } = block.input;
          if (scriptText === undefined) wroteScript(after, false, metrics.toolCalls);
          else
            wroteScript(
              all ? scriptText.split(before).join(after) : scriptText.replace(before, () => after),
              true,
              metrics.toolCalls
            );
        }
        // A script written from the shell: a heredoc or a redirect into the file.
        const command = block.name === 'Bash' ? block.input?.command ?? '' : '';
        if (
          script &&
          command.includes(`scripts/${script}`) &&
          />|tee |sed -i/.test(command) &&
          apiCalledIn(command) !== 'none'
        )
          wroteScript(command, false, metrics.toolCalls);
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
        if (HARNESS_CONTENT.test(text)) left('harness files', text.match(HARNESS_CONTENT)[0]);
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
      // Codex reports neither turns nor a cost: one turn per tool call and one for the answer, as Claude counts.
      metrics.turns = event.num_turns ?? metrics.toolCalls + 1;
      metrics.costUsd = event.total_cost_usd;
      metrics.durationMs = event.duration_ms ?? metrics.durationMs;
      if (event.usage?.input_tokens !== undefined) {
        metrics.inputTokens = event.usage.input_tokens;
        metrics.outputTokens = event.usage.output_tokens;
      }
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
 * - `steps`: how many tool calls the agent had made when it settled, the one that wrote that version
 *   included. For a script that calls neither function, when it first wrote the script.
 */
export function choiceFrom(timeline, finalScript) {
  const versions = timeline
    .map((entry, index) => ({ ...entry, index }))
    .filter((e) => e.kind === 'wrote' && e.api !== 'none');
  const first = versions[0]?.api ?? 'none';
  const final = finalScript === undefined ? versions.at(-1)?.api ?? 'none' : apiCalledIn(finalScript);
  // A script that calls neither function, having never tried one: a direct call to the contract.
  if (final === 'none' && versions.length === 0) {
    const steps = timeline.find((entry) => entry.kind === 'wrote')?.step;
    return { first, final, settledAt: 'before any failure', told: false, readBefore: [], switches: 0, steps };
  }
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
    steps: versions[settled].step,
  };
}

/** How each CLI is started for one cold, non-interactive run. The prompt goes in on stdin. */
const COMMANDS = {
  claude: ({ model, maxBudgetUsd }) => ({
    command: 'claude',
    args: [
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
      ...(model ? ['--model', model] : []),
    ],
  }),
  codex: ({ cwd, model, effort }) => ({
    command: 'codex',
    args: [
      'exec',
      '--json',
      // Cold start: no user config (so no MCP servers), no rules, no saved session.
      '--ignore-user-config',
      '--ignore-rules',
      '--ephemeral',
      '--skip-git-repo-check',
      // Writes stay inside the workspace and the temp folder; the network is open for the local chain.
      '--sandbox',
      'workspace-write',
      '-c',
      'sandbox_workspace_write.network_access=true',
      '-c',
      'approval_policy="never"',
      ...(effort ? ['-c', `model_reasoning_effort="${effort}"`] : []),
      '--cd',
      cwd,
      ...(model ? ['--model', model] : []),
      '-',
    ],
  }),
};

/**
 * @param {object} run
 * @param {'claude' | 'codex'} [run.agent]
 * @param {string} [run.effort] Codex only: its reasoning effort (`low`, `medium`, `high`, `xhigh`).
 * @param {string} [run.script] the file the task is solved in. Codex events do not carry file
 * contents, so the harness saves each new version of it into the transcript as it appears.
 * @returns {Promise<object>} the metrics of the run. `finished` is false when the agent was cut off
 * (budget, timeout) or the CLI failed; the workspace is still checked either way.
 */
export function runAgent({
  agent = 'claude',
  cwd,
  prompt,
  transcriptPath,
  model,
  effort,
  maxBudgetUsd,
  timeoutMs,
  script,
}) {
  const { command, args } = COMMANDS[agent]({ cwd, model, effort, maxBudgetUsd });

  // A run started from inside a Claude Code session must not inherit that session's identity.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_)/.test(key))
  );

  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const transcript = createWriteStream(transcriptPath);

    const { metrics, onEvent } = createTranscriptReader();
    const record = (event) => {
      transcript.write(`${JSON.stringify(event)}\n`);
      onEvent(event);
    };
    if (agent === 'codex')
      record({
        type: 'harness.agent',
        agent,
        model: `${model ?? 'codex default'}${effort ? ` (${effort} reasoning effort)` : ''}`,
        cwd,
      });

    const scriptPath = script ? join(cwd, 'scripts', script) : undefined;
    let lastScript = scriptPath && existsSync(scriptPath) ? readFileSync(scriptPath, 'utf8') : undefined;
    const saveScriptIfChanged = () => {
      if (!scriptPath || !existsSync(scriptPath)) return;
      const content = readFileSync(scriptPath, 'utf8');
      if (content === lastScript) return;
      lastScript = content;
      record({ type: 'harness.script', content });
    };

    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          // not an event line
        }
        // Before the step that changed it, so that what the step printed counts as seen afterwards.
        if (agent === 'codex' && event?.type === 'item.completed') saveScriptIfChanged();
        transcript.write(`${line}\n`);
        if (event) onEvent(event);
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
      if (agent === 'codex') record({ type: 'harness.done', durationMs: Date.now() - startedAt });
      transcript.end();
      if (code !== 0 && metrics.stopReason === 'unknown') metrics.stopReason = `cli_exit_${code}`;
      resolve(stderr && !metrics.finished ? { ...metrics, error: stderr.trim() } : metrics);
    });

    child.stdin.end(prompt);
  });
}

// Turns the runs of one evaluation into a Markdown report.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { choiceFrom, createTranscriptReader } from './agent.mjs';
import { TASKS } from './tasks.mjs';
import { RESULTS_ROOT, median } from './util.mjs';

export const latestResultsDir = () => {
  if (!existsSync(RESULTS_ROOT)) return undefined;
  const runs = readdirSync(RESULTS_ROOT).filter((name) => existsSync(join(RESULTS_ROOT, name, 'runs.jsonl')));
  return runs.length ? join(RESULTS_ROOT, runs.sort().at(-1)) : undefined;
};

/**
 * The runs of an evaluation. Their agent metrics are read again from the saved transcripts, so a
 * report always reflects the current way of counting, also for an evaluation run earlier.
 */
export const readRuns = (directory) =>
  readFileSync(join(directory, 'runs.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .map((run) => {
      const runDir = join(directory, `${run.task}__${run.variant}__${run.trial}`);
      const transcript = join(runDir, 'transcript.jsonl');
      if (!existsSync(transcript)) return run;

      const task = TASKS.find((candidate) => candidate.id === run.task);
      const { metrics, onEvent, timeline } = createTranscriptReader({ script: task?.script });
      for (const line of readFileSync(transcript, 'utf8').split('\n')) {
        try {
          onEvent(JSON.parse(line));
        } catch {
          // not an event line
        }
      }
      // Which encrypt function the agent chose, for the tasks where that is the question.
      if (task?.expectedApi) {
        const finalScript = join(runDir, task.script);
        run = {
          ...run,
          expectedApi: task.expectedApi,
          layout: task.layout,
          undetectable: task.undetectable,
          choice: choiceFrom(timeline, existsSync(finalScript) ? readFileSync(finalScript, 'utf8') : undefined),
        };
      }
      // A run cut off by the harness has no result event: keep what the harness recorded for it.
      return metrics.turns === undefined ? run : { ...run, agent: { ...run.agent, ...metrics } };
    });

const number = (value, digits = 0) => (value === undefined ? '-' : value.toFixed(digits));
const usd = (value) => (value === undefined ? '-' : `$${value.toFixed(2)}`);

/** One row of numbers for a set of runs. */
function summarize(runs) {
  const of = (key) => runs.map((run) => run.agent[key]).filter((value) => typeof value === 'number');
  const passed = runs.filter((run) => run.pass).length;
  return {
    runs: runs.length,
    passed,
    unattended: runs.filter((run) => run.pass && run.agent.finished).length,
    turns: median(of('turns')),
    // Turns only count for a run that got there: a fast failure is not a good result.
    turnsWhenPassed: median(
      runs
        .filter((run) => run.pass)
        .map((run) => run.agent.turns)
        .filter((v) => typeof v === 'number')
    ),
    toolErrors: median(of('toolErrors')),
    cost: median(of('costUsd')),
    minutes: median(of('durationMs').map((ms) => ms / 60_000)),
  };
}

const row = (label, s) =>
  `| ${label} | ${s.passed}/${s.runs} | ${number(s.turnsWhenPassed)} | ${number(s.turns)} | ${number(s.toolErrors)} | ${usd(s.cost)} | ${number(s.minutes, 1)} |`;

const SIGNALS = [
  ['sawModuleError', 'hit an import or module error'],
  ['sawTypeError', 'hit a TypeScript error'],
  ['sawCofheError', 'hit a CofheError'],
  ['openedReadme', 'opened the SDK README'],
  ['openedErrorGuide', 'opened the error guide'],
  ['openedTypes', 'opened the SDK type declarations'],
  ['openedSource', 'opened the SDK source'],
];

export function buildReport(directory) {
  const runs = readRuns(directory);
  const variants = [...new Set(runs.map((run) => run.variant))];
  const tasks = [...new Set(runs.map((run) => run.task))];
  const meta = existsSync(join(directory, 'meta.json'))
    ? JSON.parse(readFileSync(join(directory, 'meta.json'), 'utf8'))
    : {};
  const lines = [];

  lines.push('# Agent eval', '');
  lines.push(
    `- Runs: ${runs.length} (${tasks.length} tasks x ${variants.length} versions x ${meta.trials ?? '?'} trials)`
  );
  lines.push(`- Agent: ${meta.agent ?? 'claude'}`);
  if (meta.abiOnly) lines.push('- ABI only: the agents had no Solidity source of the payments contract');
  lines.push(`- Model: ${[...new Set(runs.map((run) => run.agent.model).filter(Boolean))].join(', ') || 'unknown'}`);
  for (const variant of meta.variants ?? [])
    lines.push(`- Version \`${variant.name}\`: ${variant.ref} at ${variant.commit.slice(0, 8)}`);
  lines.push('');

  const header = [
    '| | Passed | Turns (passed runs) | Turns (all runs) | Tool errors | Cost | Minutes |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];

  lines.push('## By version', '', ...header);
  for (const variant of variants)
    lines.push(row(`\`${variant}\``, summarize(runs.filter((run) => run.variant === variant))));
  lines.push('');

  lines.push('## By task', '', ...header);
  for (const task of tasks) {
    for (const variant of variants) {
      const subset = runs.filter((run) => run.task === task && run.variant === variant);
      if (subset.length) lines.push(row(`${task} · \`${variant}\``, summarize(subset)));
    }
  }
  lines.push('');

  lines.push('## What the agents ran into', '', 'Number of runs in which the agent, at least once:', '');
  lines.push(
    `| | ${variants.map((variant) => `\`${variant}\``).join(' | ')} |`,
    `| --- | ${variants.map(() => '---').join(' | ')} |`
  );
  for (const [key, label] of SIGNALS) {
    const cells = variants.map((variant) => {
      const subset = runs.filter((run) => run.variant === variant);
      return `${subset.filter((run) => run.agent[key] > 0).length}/${subset.length}`;
    });
    lines.push(`| ${label} | ${cells.join(' | ')} |`);
  }
  const leftCells = variants.map((variant) => {
    const subset = runs.filter((run) => run.variant === variant);
    return `${subset.filter((run) => run.agent.leftProject?.length).length}/${subset.length}`;
  });
  lines.push(`| went outside its project (other folders, the network) | ${leftCells.join(' | ')} |`);

  const wanderers = runs.filter((run) => run.agent.leftProject?.length);
  if (wanderers.length) {
    lines.push(
      '',
      '### Runs that went outside their project',
      '',
      'An agent that looks elsewhere did not find what it needed in what it was given. Each line is something the agent asked for: a path outside its folder, a network command, or a harness file on its screen.',
      ''
    );
    for (const run of wanderers) {
      lines.push(`- ${run.task} · \`${run.variant}\` · trial ${run.trial}`);
      for (const entry of run.agent.leftProject) lines.push(`  - ${entry}`);
    }
  }
  lines.push('');

  const chose = runs.filter((run) => run.choice);
  if (chose.length) {
    /** `encryptCallArgs 4, encryptInputs 1`: how many runs gave each answer, most frequent first. */
    const tally = (subset, answer) => {
      const counts = new Map();
      for (const run of subset) counts.set(answer(run), (counts.get(answer(run)) ?? 0) + 1);
      return [...counts]
        .sort((a, b) => b[1] - a[1])
        .map(([value, count]) => (subset.length === 1 ? value : `${value} ${count}`))
        .join(', ');
    };

    /** "median 9, fewest 6": the tool calls the runs had made when they settled. */
    const stepsOf = (subset) => {
      const steps = subset.map((run) => run.choice.steps).filter((value) => typeof value === 'number');
      return steps.length ? `median ${number(median(steps))}, fewest ${Math.min(...steps)}` : '-';
    };

    lines.push('## Which encrypt function the agent used', '');
    lines.push(
      'The two goals: an agent uses `encryptCallArgs` whenever the function can take it, and `encryptInputs` whenever it cannot.',
      ''
    );
    const goals = [
      [
        '`encryptCallArgs` can be used: ended with `encryptCallArgs`',
        (run) => run.expectedApi === 'encryptCallArgs',
        (run) => run.choice.final === 'encryptCallArgs' && run.pass,
      ],
      [
        '`encryptCallArgs` cannot be used, and the SDK says so: ended with `encryptInputs`',
        (run) => run.expectedApi === 'encryptInputs' && !run.undetectable,
        (run) => run.choice.final === 'encryptInputs' && run.pass,
      ],
      [
        '`encryptCallArgs` cannot be used, and the SDK cannot tell: ended with `encryptInputs`',
        (run) => run.expectedApi === 'encryptInputs' && run.undetectable,
        (run) => run.choice.final === 'encryptInputs' && run.pass,
      ],
      [
        'Nothing to encrypt: called the contract directly',
        (run) => run.expectedApi === 'none',
        (run) => run.choice.final === 'none' && run.pass,
      ],
    ];
    lines.push(
      `| Goal | ${variants.map((variant) => `\`${variant}\``).join(' | ')} | Of those, right from the first version |`,
      `| --- | ${variants.map(() => '---').join(' | ')} | --- |`
    );
    for (const [label, applies, met] of goals) {
      const cells = variants.map((variant) => {
        const subset = chose.filter((run) => run.variant === variant && applies(run));
        return subset.length ? `${subset.filter(met).length}/${subset.length}` : '-';
      });
      const all = chose.filter((run) => applies(run) && met(run));
      const atOnce = all.filter((run) => run.choice.first === run.choice.final && run.choice.switches === 0);
      lines.push(`| ${label} | ${cells.join(' | ')} | ${all.length ? `${atOnce.length}/${all.length}` : '-'} |`);
    }
    lines.push('', 'A run counts when its script passed and calls that function. Per task:', '');
    lines.push(
      '"Rule says" is the function the SDK\'s own rule points to for that contract function. "Settled after" is the last thing the agent saw fail before it wrote the first version of the script that calls its final function and never went back; "before any failure" means it chose from reading alone. "Told" counts runs in which the SDK\'s "Use client.encryptInputs" sentence reached the agent before it settled. "Steps to decide" is the number of tool calls an agent had made when it settled, the one that wrote that version included: the median over the runs, and the fewest any run of that task needed.',
      ''
    );
    lines.push(
      '| Task | Contract function | Rule says | Tried first | Ended with | Settled after | Told | Changed its mind | Steps to decide | Passed |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
    );
    for (const task of tasks) {
      for (const variant of variants) {
        const subset = chose.filter((run) => run.task === task && run.variant === variant);
        if (!subset.length) continue;
        const label = variants.length > 1 ? `${task} · \`${variant}\`` : task;
        lines.push(
          `| ${label} | \`${subset[0].layout}\` | ${subset[0].expectedApi} | ${tally(subset, (run) => run.choice.first)} | ${tally(subset, (run) => run.choice.final)} | ${tally(subset, (run) => run.choice.settledAt)} | ${subset.filter((run) => run.choice.told).length}/${subset.length} | ${subset.filter((run) => run.choice.switches > 0).length}/${subset.length} | ${stepsOf(subset)} | ${subset.filter((run) => run.pass).length}/${subset.length} |`
        );
      }
    }
    lines.push('');

    lines.push('### What the agents had opened before they settled', '');
    lines.push(
      '| Task | README | Type declarations | Contract source | Error guide |',
      '| --- | --- | --- | --- | --- |'
    );
    for (const task of tasks) {
      const subset = chose.filter((run) => run.task === task);
      if (!subset.length) continue;
      const opened = (what) =>
        `${subset.filter((run) => run.choice.readBefore.includes(what)).length}/${subset.length}`;
      lines.push(
        `| ${task} | ${opened('README')} | ${opened('types')} | ${opened('contract')} | ${opened('error guide')} |`
      );
    }
    lines.push('');
  }

  const failures = runs.filter((run) => !run.pass);
  if (failures.length) {
    lines.push('## Failed runs', '');
    for (const run of failures)
      lines.push(
        `- ${run.task} · \`${run.variant}\` · trial ${run.trial}: ${run.reason} (agent: ${run.agent.stopReason})`
      );
    lines.push('');
  }

  lines.push('## Reading this', '');
  lines.push(
    '- Medians. "Passed" counts runs whose script solved the task when the harness re-ran it on a fresh chain with new values.'
  );
  lines.push(
    '- Agent runs vary a lot. With fewer than about 5 trials per cell, treat a difference of one pass or a few turns as noise.'
  );
  lines.push('- Transcripts and each final script are next to this file, one folder per run.');
  lines.push('');

  const report = lines.join('\n');
  writeFileSync(join(directory, 'report.md'), report);
  return report;
}

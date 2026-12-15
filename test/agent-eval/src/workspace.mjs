// A workspace is one copy of the fixture project with one variant installed and its own local
// chain. The agent works in it, then the harness checks it.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { ACCOUNT_KEY, connectChain } from './chain.mjs';
import { EVAL_HOME, PACKAGE_ROOT, log, run, runOrThrow } from './util.mjs';

const FIXTURE = join(PACKAGE_ROOT, 'fixture');
const VAULT_ARTIFACT = 'artifacts/contracts/EvalVault.sol/EvalVault.json';
const PAYMENTS_ARTIFACT = 'artifacts/contracts/EvalPayments.sol/EvalPayments.json';

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/**
 * Makes an installed project look as if its @cofhe packages came from the registry: the manifest
 * names their versions, and the package manager's own records are gone. Until then they give the
 * path of the tarballs, which leads an agent into the harness's folder.
 */
function forgetTarballs(base) {
  const manifestPath = join(base, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  for (const group of ['dependencies', 'devDependencies']) {
    for (const [name, range] of Object.entries(manifest[group] ?? {})) {
      if (!String(range).startsWith('file:')) continue;
      manifest[group][name] = JSON.parse(
        readFileSync(join(base, 'node_modules', name, 'package.json'), 'utf8')
      ).version;
    }
  }
  delete manifest.pnpm;
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  for (const record of [
    'pnpm-lock.yaml',
    'node_modules/.modules.yaml',
    'node_modules/.pnpm-workspace-state-v1.json',
    'node_modules/.pnpm/lock.yaml',
  ])
    rmSync(join(base, record), { force: true });
}

/**
 * The fixture with `variant` installed and the contract compiled. Built once per variant, then
 * copied for every run: installing takes a minute, copying a second.
 */
export async function prepareBase(variant) {
  const base = join(EVAL_HOME, 'base', variant.name);
  const stamp = join(base, '.eval-base.json');
  // `layout` changes when the way the project is prepared does, so that cached ones are rebuilt.
  const identity = JSON.stringify({ commit: variant.commit, tarballs: variant.tarballs, layout: 2 });

  if (variant.commit !== 'worktree' && existsSync(stamp) && readFileSync(stamp, 'utf8') === identity) return base;

  log(`${variant.name}: installing the fixture project`);
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  cpSync(FIXTURE, base, { recursive: true });

  let manifest = readFileSync(join(base, 'package.json'), 'utf8');
  for (const [placeholder, packageName] of [
    ['__COFHE_SDK__', '@cofhe/sdk'],
    ['__COFHE_MOCK_CONTRACTS__', '@cofhe/mock-contracts'],
    ['__COFHE_HARDHAT_PLUGIN__', '@cofhe/hardhat-plugin'],
  ]) {
    manifest = manifest.replaceAll(placeholder, `file:${variant.tarballs[packageName]}`);
  }
  writeFileSync(join(base, 'package.json'), manifest);

  // --ignore-workspace: never let a pnpm-workspace.yaml further up claim this project.
  await runOrThrow('pnpm', ['install', '--ignore-workspace', '--prefer-offline'], { cwd: base });
  await runOrThrow('npx', ['hardhat', 'compile'], { cwd: base });
  forgetTarballs(base);

  // The payments ABI as a typed constant, the way an app's own tooling would give it. With it the
  // compiler can read the functions, so the SDK's compile-time checks are part of what is measured.
  const payments = JSON.parse(readFileSync(join(base, PAYMENTS_ARTIFACT), 'utf8'));
  writeFileSync(
    join(base, 'scripts/paymentsAbi.ts'),
    `// ABI of contracts/EvalPayments.sol, written from the compiled contract. Provided: do not change.\nexport const paymentsAbi = ${JSON.stringify(payments.abi, null, 2)} as const;\n`
  );

  writeFileSync(stamp, identity);
  return base;
}

/**
 * Copies the base into a fresh directory, starts a Hardhat node in it and deploys the vault.
 * @returns the workspace, with `stop()` to shut the node down.
 */
export async function startWorkspace(base, directory) {
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  // -c clones on APFS (instant, no extra disk); plain -R everywhere else.
  const cloned = await run('cp', ['-cR', `${base}/.`, directory]);
  if (cloned.code !== 0) await runOrThrow('cp', ['-R', `${base}/.`, directory]);
  rmSync(join(directory, '.eval-base.json'), { force: true });

  const port = await freePort();
  const rpcUrl = `http://127.0.0.1:${port}`;
  const node = spawn('npx', ['hardhat', 'node', '--port', String(port), '--hostname', '127.0.0.1'], {
    cwd: directory,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // its own process group, so stop() takes the node's children with it
  });
  let nodeOutput = '';
  node.stdout.on('data', (chunk) => (nodeOutput = (nodeOutput + chunk).slice(-4000)));
  node.stderr.on('data', (chunk) => (nodeOutput = (nodeOutput + chunk).slice(-4000)));

  const stop = () => {
    try {
      process.kill(-node.pid, 'SIGKILL');
    } catch {
      // already gone
    }
  };

  try {
    const chain = connectChain(rpcUrl);
    const deadline = Date.now() + 90_000;
    while (!(await chain.mocksReady())) {
      if (node.exitCode !== null) throw new Error(`hardhat node exited:\n${nodeOutput}`);
      if (Date.now() > deadline) throw new Error(`hardhat node did not deploy the mocks in 90s:\n${nodeOutput}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    const artifact = JSON.parse(readFileSync(join(directory, VAULT_ARTIFACT), 'utf8'));
    const vaultAddress = await chain.deployVault(artifact);
    const paymentsAddress = await chain.deployPayments(
      JSON.parse(readFileSync(join(directory, PAYMENTS_ARTIFACT), 'utf8'))
    );
    writeFileSync(
      join(directory, 'eval-env.json'),
      JSON.stringify({ rpcUrl, chainId: 31337, privateKey: ACCOUNT_KEY, vaultAddress, paymentsAddress }, null, 2)
    );

    return { directory, chain, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

/** Type-checks the project the way the prompt says to. */
export async function typeCheck(workspace) {
  const result = await run('npx', ['tsc', '--noEmit'], { cwd: workspace.directory, timeoutMs: 180_000 });
  return { ok: result.code === 0, output: `${result.stdout}\n${result.stderr}`.trim() };
}

/** Runs the task's script the way the prompt says to, and reports what it printed. */
export async function runScript(workspace, script, timeoutMs = 180_000) {
  const result = await run('npx', ['tsx', `scripts/${script}`], { cwd: workspace.directory, timeoutMs });
  return { exitCode: result.code, timedOut: result.timedOut, stdout: result.stdout, stderr: result.stderr };
}

/**
 * Decides whether the script in the workspace solves the task. The chain is rewound to the state
 * before the agent touched it and seeded with new values, then the script runs once.
 */
export async function checkTask(workspace, task, cleanSnapshot, attempt) {
  await workspace.chain.revert(cleanSnapshot);
  const nextSnapshot = await workspace.chain.snapshot();
  const seeded = await task.seed(workspace.chain, attempt);

  const scriptRun = await runScript(workspace, task.script);
  const tail = `${scriptRun.stdout}\n${scriptRun.stderr}`.trim().split('\n').slice(-15).join('\n');

  let verdict;
  if (scriptRun.timedOut) verdict = { pass: false, reason: 'the script did not finish in 180s' };
  else if (scriptRun.exitCode !== 0)
    verdict = { pass: false, reason: `the script exited with code ${scriptRun.exitCode}` };
  else verdict = await task.check(workspace.chain, scriptRun, seeded);

  return { ...verdict, scriptTail: tail, nextSnapshot };
}

/**
 * Takes all Solidity of the project out of a workspace, for `--abi-only`: both contracts' source
 * files (the vault's too: it is not the contract under test, but it shows how a contract takes
 * encrypted inputs), the compiler's build info (which holds the sources) and the generated types.
 * The payments ABI stays, in `scripts/paymentsAbi.ts`, and so does the vault's compiled artifact,
 * which `scripts/env.ts` reads and which holds no source.
 */
export function hidePaymentsSource(directory) {
  for (const path of [
    'contracts',
    'artifacts/contracts/EvalPayments.sol',
    'artifacts/build-info',
    'cache',
    'typechain-types',
  ])
    rmSync(join(directory, path), { recursive: true, force: true });
  for (const file of ['scripts/env.ts', 'scripts/paymentsAbi.ts']) {
    const path = join(directory, file);
    writeFileSync(path, readFileSync(path, 'utf8').replaceAll('contracts/EvalPayments.sol', 'the payments contract'));
  }
}

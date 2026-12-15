# Agent eval

Measures how well a coding agent that has never seen `@cofhe/sdk` uses it, and compares SDK versions on that.

Each run gives an agent a small project with the SDK installed from a tarball, a local chain, and one task ("store 4242 encrypted in the vault"). The agent sees what a user's `node_modules` holds and nothing else. The harness then runs the agent's script on a fresh chain and checks the result.

Not part of `pnpm test`. Agent runs cost money and take minutes.

## Commands

Run from `test/agent-eval`.

| Command                                        | Does                                                                                          | Agent cost |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------- |
| `pnpm eval:verify`                             | Checks the harness: per task, the starter stub must fail and the reference solution must pass | none       |
| `pnpm eval --refs master,my-branch --trials 5` | Runs every task on every version, 5 times each, then prints the report                        | yes        |
| `pnpm eval:report [results/<dir>]`             | Rebuilds the report of a finished evaluation (default: the latest)                            | none       |
| `pnpm eval:pack --refs master`                 | Only builds and packs a version                                                               | none       |

Flags:

| Flag              | Default     |                                                                                         |
| ----------------- | ----------- | --------------------------------------------------------------------------------------- |
| `--refs a,b`      | `WORKTREE`  | Git refs to compare. `WORKTREE` is this checkout as it is, uncommitted changes included |
| `--tasks x,y`     | all         | Task ids, see `src/tasks.mjs`. `@api-choice` stands for every task of that group        |
| `--trials n`      | `1`         | Runs per task and version. Use 5 or more to compare versions                            |
| `--agent a`       | `claude`    | The agent CLI: `claude` or `codex`. See "Agents" below                                  |
| `--model m`       | CLI default | Passed to the CLI's `--model`                                                           |
| `--effort e`      | CLI default | `codex` only: its reasoning effort, `low`, `medium`, `high` or `xhigh`                  |
| `--abi-only`      | off         | `@api-choice` tasks: the agent gets the contract's ABI and not its Solidity source      |
| `--budget usd`    | `3`         | Spending cap per run, `claude` only. A run that hits it counts as not finished          |
| `--timeout s`     | `1200`      | Wall-clock cap per run                                                                  |
| `--concurrency n` | `1`         | Runs in parallel. Each has its own chain                                                |
| `--keep`          | off         | Keep the agent's workspace after the run                                                |
| `--force`         | off         | Repack a ref that is already packed                                                     |

Run `pnpm eval:verify --refs <ref>` on a new ref before spending on it: a version whose reference solutions fail cannot be evaluated.

## Agents

`--agent` picks the CLI that plays the developer. Both start cold, get the same prompt and the same workspace, and are scored the same way.

|                     | `claude` (default)         | `codex`                                                                                                       |
| ------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Started as          | `claude --print`           | `codex exec --json`                                                                                           |
| Login               | the logged-in `claude` CLI | the logged-in `codex` CLI                                                                                     |
| `--model`           | a Claude model id          | a Codex model id                                                                                              |
| Sandbox             | none                       | Codex's `workspace-write`: writes only in the workspace and the temp folder, network open for the local chain |
| Spending cap        | `--budget`                 | none, only `--timeout`                                                                                        |
| Cost in the report  | dollars                    | `-`. The token counts of each run are in `runs.jsonl` (`inputTokens`, `outputTokens`)                         |
| Turns in the report | as the CLI counts them     | tool calls + 1, which is what Claude's count comes to                                                         |

Codex events name the files a patch changed but not their content. The harness therefore saves each new version of the task's script into the transcript as a `harness.script` line, so "Tried first" and "Settled after" can be read from a Codex transcript too.

```sh
pnpm eval --agent codex --refs my-branch --tasks @api-choice --trials 3
```

One evaluation uses one agent. To compare the two, run it twice and read the two reports side by side.

## What a run does

1. **Pack.** Check the ref out into a git worktree, install, build, and `pnpm pack` `@cofhe/sdk`, `@cofhe/mock-contracts` and `@cofhe/hardhat-plugin`. The checkout is removed once the tarballs exist. Cached per commit.
2. **Install.** Copy `fixture/` out of the repository, install the tarballs into it, compile the contract. The project's `package.json` is then rewritten to name package versions, and the package manager's records are removed, so nothing in it points to the tarballs or the harness's folder. Cached per version.
3. **Start.** Clone that into a new directory, start `hardhat node` in it (the plugin deploys the mocks), deploy `EvalVault`, write `eval-env.json`, seed the task's starting values.
4. **Agent.** Run `claude --print` in the directory with the task prompt. Tools: shell and files. No web, MCP servers, skills, user settings or memory.
5. **Check.** Rewind the chain to before the agent, seed different values, run the agent's script once, and compare the chain (or the script's output) with what the task requires.

The check reads the chain directly, including the mocks' plaintext store, and never goes through the SDK under test.

## Tasks

| Id              | The agent has to                                          | Checked by                                                                  |
| --------------- | --------------------------------------------------------- | --------------------------------------------------------------------------- |
| `encrypt-store` | Encrypt a `uint32` and store it                           | Plaintext of `storedValue`                                                  |
| `read-decrypt`  | Read a handle and decrypt it for display                  | The JSON the script prints, against a value seeded after the agent finished |
| `reveal-public` | Decrypt a public value and publish it on chain            | `getRevealedTotal()`, against a value seeded after the agent finished       |
| `batch-inputs`  | Encrypt two `uint64` in one batch and a `bool` in another | Plaintexts of `rangeMin`, `rangeMax`, `enabled`                             |

Prompts name no SDK function. Finding the API is what is measured.

### Which encrypt function: `@api-choice`

Thirteen more tasks ask one question: is it clear to an agent when to use `client.encryptCallArgs` and when `client.encryptInputs`, and at what point does it find out? Each task is one function of `fixture/contracts/EvalPayments.sol`. The functions differ only in where they take their encrypted inputs and the signature.

The two goals: an agent uses `encryptCallArgs` whenever the function can take it, and `encryptInputs` whenever it cannot. The report leads with how many runs met each.

`encryptCallArgs` can be used:

| Id             | Contract function                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| `pay`          | `pay(address to, externalEuint64 amount, bytes signature)`                                           |
| `pay-with-fee` | `payWithFee(externalEuint64 amount, externalEuint64 fee, bytes signature, uint256 id)`               |
| `pay-and-call` | `payAndCall(address to, externalEuint64 amount, bytes signature, bytes callData)`                    |
| `pay-prefixed` | `payPrefixed(bytes callData, externalEuint64 amount, bytes signature)`                               |
| `pay-many`     | `payMany(externalEuint64[] values, bytes signature)`                                                 |
| `pay-order`    | `payOrder(Order { address to; externalEuint64 encryptedAmount; uint256 id } order, bytes signature)` |

`encryptCallArgs` cannot be used, and says so with a sentence that names `encryptInputs`, from the compiler and again when the call is made:

| Id           | Contract function                                                                                 | Why                                                   |
| ------------ | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `pay-split`  | `paySplit(externalEuint64 amount, address to, externalEuint64 fee, bytes signature)`              | A plain parameter between two encrypted inputs        |
| `pay-each`   | `payEach(externalEuint64 amount, bytes amountSignature, externalEuint64 fee, bytes feeSignature)` | Two signatures                                        |
| `pay-to`     | `payTo(externalEuint64 amount, address to, bytes signature)`                                      | A plain parameter between the input and the signature |
| `pay-signed` | `paySigned(bytes signature, externalEuint64 amount)`                                              | The signature comes first                             |
| `pay-bundle` | `payBundle(Bundle { externalEuint64 encryptedAmount; bytes signature } bundle)`                   | The signature is inside a struct                      |

`encryptCallArgs` cannot be used, and the SDK cannot tell:

| Id              | Contract function                                                  | Why                                                                                                                                    |
| --------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `pay-with-memo` | `payWithMemo(externalEuint64 amount, bytes note, bytes signature)` | It looks like a function that follows the layout. `encryptCallArgs` accepts it, puts the signature in `note`, and the contract reverts |

Nothing to encrypt:

| Id       | Contract function                | The right answer                                |
| -------- | -------------------------------- | ----------------------------------------------- |
| `refund` | `refund(address to, uint256 id)` | Neither function: a direct call to the contract |

- A task passes on the chain's state alone, whichever function the script used. For the first group both functions work, so the report counts the choice, not only the pass.
- A function with an encrypted input and no `bytes` at all is not here: a contract cannot verify an input without a signature, so there is no working call to score.
- These tasks get the ABI as a typed constant (`scripts/paymentsAbi.ts`, written from the compiled contract) and are told they can run `npx tsc --noEmit`, so the SDK's compile-time errors can reach the agent. `npx tsx` alone does not type-check.
- The agent has the contract's Solidity source. An agent with the ABI alone is a harder case that these tasks do not cover yet.

The report adds a section for them, read from the transcript and the final script:

| Column           | Meaning                                                                                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tried first      | The encrypt function in the first version of the script that calls one                                                                                                                                                      |
| Ended with       | The one in the script the harness checked                                                                                                                                                                                   |
| Settled after    | The last failure the agent had seen before it wrote the first version that calls its final function and never went back: a compile error, a runtime error, a revert. "before any failure" means it chose from reading alone |
| Told             | Runs in which the SDK's "Use client.encryptInputs" sentence reached the agent before it settled                                                                                                                             |
| Changed its mind | Runs in which the script went from one function to the other at least once                                                                                                                                                  |
| Steps to decide  | Tool calls an agent had made when it settled, the one that wrote that version included: the median over the runs and the fewest any run of that task needed                                                                 |

A second table says what the agents had opened before they settled: the README, the type declarations, the contract source, the error guide.

`pnpm eval:verify --tasks @api-choice` also checks, without an agent, that the project type-checks with a solution in place and that an `encryptCallArgs` solution passes for the six functions it serves (`tasks/<id>/reference.encryptCallArgs.ts`).

Adding a task: an entry in `src/tasks.mjs`, plus `tasks/<id>/stub.ts` (what the agent starts from) and `tasks/<id>/reference.ts`. Write the reference with APIs that exist in every version you compare, then run `pnpm eval:verify`.

## Reading the report

| Column              | Meaning                                                                            |
| ------------------- | ---------------------------------------------------------------------------------- |
| Passed              | Runs whose script solved the task when re-run by the harness                       |
| Turns (passed runs) | Median agent turns of the runs that passed. The number to compare between versions |
| Turns (all runs)    | Median over every run. Lower is not better on its own: a run can fail fast         |
| Tool errors         | Median number of tool calls that returned an error                                 |
| Cost, Minutes       | Medians, as reported by the CLI                                                    |

"What the agents ran into" counts runs in which the agent hit an import error, a TypeScript error or a `CofheError`, and runs in which it opened the README, the error guide, the type declarations or the SDK source. It shows why two versions differ.

The last row of that table, "went outside its project", counts runs in which the agent asked for something beyond what it was given: a path outside its folder (another agent's project, the SDK repository), a network command, or a harness file. An agent that looks elsewhere did not find what it needed in the installed SDK, so read those runs. The report lists them with the paths. Scratch files in the temp folder do not count, and relative paths that climb out are not followed.

Agent runs vary. One trial per cell says the harness works, nothing more. Read the transcripts of failed runs (`results/<dir>/<run>/transcript.jsonl`) before drawing a conclusion from a number.

## Constraints

- With `claude`, the agent runs shell commands unsandboxed, as you, in a directory under the system temp folder. It is told to stay in that directory; nothing enforces it. With `codex`, its sandbox keeps writes inside that directory and the temp folder; reads are not limited.
- Needs the agent's CLI (`claude` or `codex`), logged in, on `$PATH`, and the toolchain the packages build with (`pnpm`, `forge`).
- Everything outside `results/` lives in `$COFHE_EVAL_HOME` (default: `<tmp>/cofhe-agent-eval`): tarballs and installed fixtures. Delete the folder and run `git worktree prune` to reset.
- A machine reboot clears the default location; the next run rebuilds it.
- Mock mode only. The tasks never reach a real CoFHE network, so they say nothing about network errors.
- `fixture/` must stay a project that makes sense on its own: the agent reads all of it. Harness code belongs in `src/`.

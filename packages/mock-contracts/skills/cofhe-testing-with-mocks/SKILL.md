---
name: cofhe-testing-with-mocks
description: >-
  How to test contracts and apps that use CoFHE (FHE.sol, @cofhe/sdk) on a local chain with the
  mock contracts. Use when writing or debugging a Hardhat or Foundry test that encrypts inputs,
  runs FHE operations or decrypts; when a test needs the plaintext behind an encrypted value;
  when starting a local node with the mocks for a frontend or script; or when a local run
  mentions MockTaskManager, MockACL, MockZkVerifier, MockThresholdNetwork, deployMocks,
  expectPlaintext or cofhe-mocks.
license: MIT
---

# Testing with the CoFHE mocks

This file ships inside `@cofhe/mock-contracts`, so it matches the installed version.

## What the mocks are

On a live network a contract calls `FHE.add(a, b)`, the TaskManager records a task, and an off-chain coprocessor computes the encrypted result. A local chain has no coprocessor. The mocks replace it:

- `MockTaskManager` is the real `TaskManager` from `@fhenixprotocol/cofhe-contracts`. It adds one thing: right after a task is created it computes the result in plaintext and keeps it next to the handle.
- `MockACL` is the real `ACL`.
- `MockZkVerifier` and `MockThresholdNetwork` stand in for the two services the SDK talks to when it encrypts inputs and decrypts values.

Because the task manager and ACL are the production code, a test goes through the same validation, access control, events and errors as a live network. Only the values are not secret: they are stored in plaintext so a test can read them.

Do not deploy the mocks to a real network.

## Pick the setup

| You have                                                         | Use                                                       |
| ---------------------------------------------------------------- | --------------------------------------------------------- |
| A Hardhat 2 project                                              | `@cofhe/hardhat-plugin`: import it in `hardhat.config.ts` |
| A Hardhat 3 project                                              | `@cofhe/hardhat-3-plugin`: add it to `plugins`            |
| A Foundry project                                                | `@cofhe/foundry-plugin`: inherit `CofheTest`              |
| A frontend, a script or anything else that needs a running chain | a [local node](#a-local-node)                             |

Hardhat needs `evmVersion: 'cancun'` in its Solidity settings. Foundry needs `isolate = true` in `foundry.toml`.

## The same task in each toolchain

| Task                          | Hardhat 2 (`@cofhe/hardhat-plugin`)                                                                                               | Hardhat 3 (`@cofhe/hardhat-3-plugin`)                                                                                 | Foundry (`@cofhe/foundry-plugin`)                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Where the API is              | `hre.cofhe`                                                                                                                       | `const { cofhe } = await network.connect()`                                                                           | inherit `CofheTest`                                                    |
| Deploy the mocks              | automatic on `hardhat test` and `hardhat node`                                                                                    | automatic on `network.connect()`                                                                                      | `deployMocks()` in `setUp()`                                           |
| Deploy them again             | `hre.cofhe.mocks.deployMocks()`                                                                                                   | `cofhe.mocks.deployMocks()`                                                                                           | `deployMocks()`                                                        |
| SDK client                    | `hre.cofhe.createClientWithBatteries(signer)`                                                                                     | `cofhe.createClientWithBatteries(walletClient)`                                                                       | `createCofheClient()`, then `client.connect(pkey)`                     |
| Read a plaintext              | `hre.cofhe.mocks.getPlaintext(ctHash)`                                                                                            | `cofhe.mocks.getPlaintext(ctHash)`                                                                                    | `getPlaintext(value)`                                                  |
| Assert a plaintext            | `hre.cofhe.mocks.expectPlaintext(ctHash, 42n)`                                                                                    | `cofhe.mocks.expectPlaintext(ctHash, 42n)`                                                                            | `expectPlaintext(value, 42)`                                           |
| The mock contracts            | `await hre.cofhe.mocks.getMockTaskManager()` (ethers contract; also `getMockACL`, `getMockZkVerifier`, `getMockThresholdNetwork`) | `cofhe.mocks.MockTaskManager` (`{ address, abi }` for viem; also `MockACL`, `MockZkVerifier`, `MockThresholdNetwork`) | `mockTaskManager`, `mockAcl`, `mockZkVerifier`, `mockThresholdNetwork` |
| Log FHE operations            | `hre.cofhe.mocks.withLogs(name, fn)`, `enableLogs()`, `disableLogs()`                                                             | `cofhe.mocks.withLogs(name, fn)`, `enableLogs()`, `disableLogs()`                                                     | `enableLogs()`, `disableLogs()`                                        |
| Gas without the mock overhead | `hre.cofhe.getAdjustedGasUsed(receipt)`                                                                                           | `cofhe.getAdjustedGasUsed(receipt)`                                                                                   | excluded from forge's metering by `deployMocks()`                      |
| Admin of the mocks            | first signer                                                                                                                      | first account                                                                                                         | `TM_ADMIN`                                                             |

A handle (`ctHash`) is the on-chain reference to an encrypted value: what `euint32.unwrap(value)` returns, and what a view function returning an `euint*` gives the SDK.

## Writing a test

1. Get a client: `createClientWithBatteries` (Hardhat) or `createCofheClient()` plus `connect` (Foundry).
2. Encrypt an input for the contract that will consume it. The signature is bound to the account, the chain and that contract:
   - SDK: `client.encryptInputs([Encryptable.uint32(5n)]).setConsumingContract(contractAddress).execute()`
   - Foundry: `client.createExternalEuint32(5, address(target))`
3. Send the transaction **from the account that encrypted the input**. In Foundry: `vm.prank(client.account())`.
4. Assert on the result with `expectPlaintext`, or decrypt through the SDK when the decrypt path is what you are testing.

In a contract, a value that is stored must be made usable later: `FHE.allowThis(value)` for the contract itself, `FHE.allow(value, account)` for anyone who will decrypt it. Access granted by an operation lasts only for that transaction.

## A local node

For work that needs a chain that outlives one test run.

```bash
# Anvil with the mocks deployed, chain id 31337. Needs Foundry.
npx cofhe-mocks node

# The mocks on a local node that is already running (Anvil or Hardhat)
npx cofhe-mocks deploy --rpc-url http://127.0.0.1:8545

# A Hardhat project: the plugin deploys the mocks into the Hardhat node
npx hardhat node
```

`cofhe-mocks` is part of `@cofhe/mock-contracts`; install that package in the project so the command is on the path. `--json` prints the addresses as one line of JSON. `--log-ops` prints each FHE operation in the node's output. `cofhe-mocks --help` lists the rest.

Connect the SDK with the `hardhat` chain. It has chain id 31337, and it tells the client to use the mocks:

```ts
import { createCofheConfig } from '@cofhe/sdk/web'; // or '@cofhe/sdk/node'
import { hardhat } from '@cofhe/sdk/chains';

const config = createCofheConfig({ supportedChains: [hardhat] });
```

From code, `startMockNode()` and `deployMocksToNode(rpcUrl)` are exported from `@cofhe/mock-contracts/node`.

The admin of the mocks on this node is its first account.

## When something reverts

On the local node, a failed transaction comes back as raw revert data (`custom error 0x71ee65cf`). Decode it with `cast`, from a Foundry project that uses `@cofhe/foundry-plugin`:

```bash
cast run <tx hash> --rpc-url http://127.0.0.1:8545 \
  --with-local-artifacts --decode-internal \
  --label 0x0000000000000000000000000000000000005000:MockTaskManager
```

Under Hardhat and in `forge test`, errors are already decoded by name.

- An SDK call threw a `CofheError`: read `error.hint`, then the section it names in `node_modules/@cofhe/sdk/skills/cofhe-errors/SKILL.md`.
- A transaction or call reverted with a custom error (`ACLNotAllowed`, `InvalidSigner`, `InvalidSecurityZone`, `InputNotInMockStorage`, …): the table in `node_modules/@cofhe/sdk/skills/cofhe-errors/SKILL.md#reverts-from-the-cofhe-contracts` gives the cause and fix for each.

The three that account for most failed tests:

| Error                   | Usual cause                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `ACLNotAllowed`         | The contract stored a value without `FHE.allowThis`, then used it in a later transaction                                            |
| `InvalidSigner`         | The transaction was not sent by the account that encrypted the input, or the input was encrypted for a different consuming contract |
| `InputNotInMockStorage` | The handle comes from before the mocks were redeployed or a snapshot was reverted                                                   |

Admin functions of the task manager and ACL (pausing, security zones, signers, the access list) can only be called by the admin in the table above. A test rarely needs them.

## Seeing what happened

- **Operation logs**: `withLogs` or `enableLogs` print each FHE operation with its inputs and result, for example `FHE.add | euint32(4473..3424)[0] + euint32(1157..3648)[1]  =>  euint32(1106..1872)[1]`. The number in brackets is the plaintext.
- **Gas**: the mocks do on-chain what the coprocessor does off-chain, so raw gas is higher than on a live network. Use the adjusted numbers in the table above. `eth_estimateGas` is never adjusted.
- **Compiler warnings from the mock sources** are hidden by the Hardhat 2 plugin. Set `COFHE_SHOW_MOCK_WARNINGS=1` to see them.

# CoFHE Hardhat Plugin

A Hardhat plugin for Fully Homomorphic Encryption (FHE) development with CoFHE.

## Installation

```bash
npm install @cofhe/hardhat-plugin
# or
yarn add @cofhe/hardhat-plugin
# or
pnpm add @cofhe/hardhat-plugin
```

## Configuration

Add the plugin to your Hardhat config:

```javascript
// hardhat.config.js or hardhat.config.ts
require('@cofhe/hardhat-plugin');
// or if using TypeScript
import '@cofhe/hardhat-plugin';

module.exports = {
  // ... other config
  cofhe: {
    logMocks: true, // Optional: Log mock FHE operations to the console (default: false)
    gasSummary: true, // Optional: Print a per-method adjusted-gas summary after tests (default: false)
    gasWarning: false, // Optional: Warn that mock gas differs from live FHE (default: false)
  },
  // Network configuration is automatically added by the plugin
};
```

The plugin automatically adds network configurations for:

- Hardhat network with deployed mock contracts
- Ethereum Sepolia testnet
- Arbitrum Sepolia testnet

## Features

### Mock Contracts

This plugin uses [@cofhe/mock-contracts](https://github.com/FhenixProtocol/cofhesdk/tree/main/packages/mock-contracts) to provide on-chain simulations of the CoFHE system. These mock contracts enable development and testing without requiring the actual off-chain FHE computation engine.

The mock contracts include:

- MockCoFHEAddressBook: Resolves the TaskManager for FHE.sol, deployed at FHE.sol's `COFHE_ADDRESS_BOOK`
- MockTaskManager: The real `TaskManager` from `@fhenixprotocol/cofhe-contracts`, plus the result of each FHE operation computed and stored on-chain
- MockThresholdNetwork: Handles decryption requests
- MockZkVerifier: Simulates verification of encrypted inputs
- MockACL: The real `ACL`, handles access control

Key differences from the real CoFHE system:

- Operations are performed on-chain instead of off-chain
- Plaintext values are stored on-chain for testing and verification
- Decryption results come from the mock threshold network instead of the real one
- Everything else in the task manager and ACL (validation, roles, events, errors) is the production code
- Operations are logged using hardhat/console.sol

The mocks are compiled with your project so Hardhat can decode their errors. Their compiler warnings are left out of the build output; set `COFHE_SHOW_MOCK_WARNINGS=1` to see them.

### Gas Reporting

The on-chain replication of off-chain FHE work makes mock transactions consume more gas than they would on a real CoFHE network. The mock task manager measures this overhead and emits a `MockGasConsumed(uint256)` event for every block of mock-only work, so the plugin can report corrected numbers:

```typescript
const tx = await myContract.doFheThings();
const receipt = await tx.wait();

// Gas usage excluding mock overhead — an estimate of real-network cost.
const adjusted = hre.cofhe.getAdjustedGasUsed(receipt);

// Or the full breakdown:
const { gasUsed, mockGas, adjustedGasUsed, mockGasEvents } = hre.cofhe.getAdjustedGasBreakdown(receipt);
```

Both are pure functions of the receipt (no RPC calls). On a real network the receipt carries no mock events, so `adjustedGasUsed` equals `gasUsed` — the same code works everywhere.

To get a per-method overview after every test run, enable the summary table in your config:

```typescript
cofhe: {
  gasSummary: true,
}
```

```
[COFHE-MOCKS] Gas summary — adjusted ≈ cost excluding mock-only overhead
┌──────────────────┬──────────────────────────┬───────┬─────────────────┬────────────────────┬───────────────┐
│ Contract         │ Method                   │ Calls │ Avg gas (mocks) │ Avg gas (adjusted) │ Mock overhead │
├──────────────────┼──────────────────────────┼───────┼─────────────────┼────────────────────┼───────────────┤
│ MyFHEContract    │ storeEncrypted(uint256)  │ 11    │ 179,897         │ 141,482            │ 21%           │
└──────────────────┴──────────────────────────┴───────┴─────────────────┴────────────────────┴───────────────┘
```

Note: `eth_estimateGas` is not adjusted — the mock work really does execute, so transactions still need the raw gas limit. Use a testnet for estimate-sensitive flows.

The summary table is reconstructed from chain history after the run: transactions rolled back by `loadFixture` or `evm_snapshot`/`evm_revert` won't appear, and the table is best-effort after forced exits — use `getAdjustedGasUsed(receipt)` inside tests for exact per-transaction numbers.

### Mock Contracts Deployment

Core mock contracts are automatically deployed when using the Hardhat network:

- Running tests: `npx hardhat test`
- Starting a local node: `npx hardhat node`

To disable this automatic deployment (for example, when your tests only use external RPCs and don't need the in-process Hardhat network), set:

```bash
COFHE_SKIP_MOCKS_DEPLOY=1
```

You can also manually deploy mock contracts:

```bash
npx hardhat task:cofhe-mocks:deploy
```

### Utility Functions

The plugin exports several utility functions for working with mock contracts:

#### Mock Utilities

```typescript
// Get plaintext value from a ciphertext hash
import { mock_getPlaintext } from '@cofhe/hardhat-plugin';
const plaintext = await mock_getPlaintext(provider, ctHash);

// Check if a plaintext exists for a ciphertext hash
import { mock_getPlaintextExists } from '@cofhe/hardhat-plugin';
const exists = await mock_getPlaintextExists(provider, ctHash);

// Test assertion for plaintext values
import { mock_expectPlaintext } from '@cofhe/hardhat-plugin';
await mock_expectPlaintext(provider, ctHash, expectedValue);
```

#### Creating a Client

```typescript
// One call: config, client, connected signer, and a self ACP
const [signer] = await hre.ethers.getSigners();
const client = await hre.cofhe.createClientWithBatteries(signer);
```

Or step by step, to customize the config:

```typescript
import { hardhat } from '@cofhe/sdk/chains';

const [signer] = await hre.ethers.getSigners();
const config = await hre.cofhe.createConfig({ supportedChains: [hardhat] });
const client = hre.cofhe.createClient(config);
await hre.cofhe.connectWithHardhatSigner(client, signer);
```

Use `hre.cofhe.createConfig` rather than `createCofheConfig` from `@cofhe/sdk/node`: it sets the Hardhat environment and wires up the mock ZK verifier signer.

## Usage in Tests

The plugin automatically deploys mock contracts when running tests:

```typescript
import { expect } from "chai";
import { mock_expectPlaintext } from "@cofhe/hardhat-plugin";

describe("My FHE Contract", function() {
  it("should store encrypted value correctly", async function() {
    const [signer] = await ethers.getSigners();
    const myContract = await ethers.deployContract("MyFHEContract");

    // Interact with your contract
    const tx = await myContract.storeEncrypted(123);
    await tx.wait();

    // Get the ciphertext hash from event logs
    const ctHash = /* extract from logs */;

    // Verify plaintext value (only works on hardhat network)
    await mock_expectPlaintext(signer.provider, ctHash, 123n);
  });
});
```

## License

MIT

## For coding agents

`@cofhe/mock-contracts`, which this plugin installs, ships a skill for testing with the mocks: `node_modules/@cofhe/mock-contracts/skills/cofhe-testing-with-mocks/SKILL.md`. It covers writing a test, asserting plaintexts, running a local node and what to do when a call reverts. Error codes and contract reverts are in `node_modules/@cofhe/sdk/skills/cofhe-errors/SKILL.md`.

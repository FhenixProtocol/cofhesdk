---
'@cofhe/mock-contracts': minor
'@cofhe/hardhat-plugin': patch
'@cofhe/sdk': patch
---

**@cofhe/mock-contracts**

Adds the `cofhe-mocks` command: `cofhe-mocks node` starts an Anvil node with the mocks deployed, `cofhe-mocks deploy` deploys them to a local node that is already running. `startMockNode` and `deployMocksToNode` are exported from `@cofhe/mock-contracts/node`. Ships a `cofhe-testing-with-mocks` skill.

**@cofhe/hardhat-plugin**

Changes the build output to leave out compiler warnings from the mock sources. Set `COFHE_SHOW_MOCK_WARNINGS=1` to see them.

**@cofhe/sdk**

Adds the reverts of the CoFHE contracts, with cause and fix, to the `cofhe-errors` skill.

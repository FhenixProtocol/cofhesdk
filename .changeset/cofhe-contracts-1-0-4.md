---
'@cofhe/mock-contracts': patch
'@cofhe/foundry-plugin': patch
'@cofhe/hardhat-plugin': patch
'@cofhe/hardhat-3-plugin': patch
---

Aligns with `@fhenixprotocol/cofhe-contracts` 1.0.4. `@cofhe/mock-contracts` and `@cofhe/foundry-plugin` now depend on 1.0.4 (previously pinned to 1.0.0), and `@cofhe/hardhat-plugin` and `@cofhe/hardhat-3-plugin` require `>=1.0.4` as a peer.

`@cofhe/mock-contracts` no longer ships its own copies of `ACPShareRegistry.sol`, `ACPTimestampRevoker.sol` and `Permissioned.sol`: cofhe-contracts 1.0.4 publishes them, and the mocks and plugins now use those. If you import one of these from `@cofhe/mock-contracts/contracts/`, import it from `@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/` instead. The contracts are unchanged, and the artifacts exported from `@cofhe/mock-contracts` are the same.

---
'@cofhe/mock-contracts': minor
'@cofhe/foundry-plugin': patch
'@cofhe/hardhat-plugin': patch
'@cofhe/hardhat-3-plugin': patch
---

**@cofhe/mock-contracts**

Removes vendored ACP Contracts. Changes the `@fhenixprotocol/cofhe-contracts` dependency from 1.0.0 to 1.0.4.

**@cofhe/foundry-plugin**

Changes the `@fhenixprotocol/cofhe-contracts` dependency from 1.0.0 to 1.0.4. `CofheTest` and `CofheClient` now take `ACP`, `ACPShareRegistry` and `ACPTimestampRevoker` from that package.

**@cofhe/hardhat-plugin**

Changes the required `@fhenixprotocol/cofhe-contracts` peer from `>=1.0.0` to `>=1.0.4`. Projects on an older version need to upgrade it.

**@cofhe/hardhat-3-plugin**

Adds `@fhenixprotocol/cofhe-contracts` `>=1.0.4` as a peer dependency. The mock stack now builds `ACPShareRegistry` and `ACPTimestampRevoker` from that package, so the project needs it installed.

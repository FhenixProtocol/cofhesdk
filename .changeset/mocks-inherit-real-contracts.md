---
'@cofhe/mock-contracts': minor
'@cofhe/hardhat-plugin': minor
'@cofhe/hardhat-3-plugin': minor
'@cofhe/foundry-plugin': minor
---

**@cofhe/mock-contracts**

Changes `MockTaskManager` and `MockACL` to inherit the `TaskManager` and `ACL` of `@fhenixprotocol/cofhe-contracts` instead of re-implementing them. Tests now run the deployed validation, roles, events and errors; the mock only adds the plaintext result of each FHE operation and logging.

**@cofhe/hardhat-plugin**

Changes `deployMocks` to link `MockTaskManager` against `TaskManagerLib` and to place `MockACL` at its fixed address. The first signer is admin of both and holds every TaskManager role.

**@cofhe/hardhat-3-plugin**

Changes `deployMocks` the same way. `cofhe.mocks.MockACL.address` is now the same after every deploy; previously a redeploy gave the ACL a new address.

**@cofhe/foundry-plugin**

**Breaking:** Changes `CofheTest.deployMocks()` to initialize the real ACL with the test contract as its admin. Access list calls on `mockTaskManager` now need `vm.prank(TM_ADMIN)`, like its other admin calls.

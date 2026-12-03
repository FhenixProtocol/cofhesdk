---
'@cofhe/mock-contracts': patch
'@cofhe/foundry-plugin': minor
'@cofhe/sdk': patch
---

**@cofhe/foundry-plugin**

Removes `CofheClient.decryptForTx_withACP`. A result that is published on chain can only be requested for a ciphertext that is publicly decryptable, so a test that used it passed locally and would fail on a real network. Use `decryptForTx_withoutACP` after the contract made the value public (`FHE.allowPublic` / `FHE.allowGlobal`), or `decryptForView` to read a private value.

**@cofhe/mock-contracts**

Removes `MockThresholdNetwork.decryptForTxWithACP`, which nothing calls any more.

**@cofhe/sdk**

Removes `decryptForTxWithACP` from the SDK's copy of the mock ABI.

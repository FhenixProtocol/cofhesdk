---
'@cofhe/mock-contracts': patch
'@cofhe/foundry-plugin': minor
'@cofhe/sdk': patch
---

**@cofhe/foundry-plugin**

Removes `CofheClient.decryptForTx_withACP`. A result that is published on chain can only be requested for a ciphertext that is publicly decryptable, so a test that used it passed locally and would fail on a real network. Use `decryptForTx` after the contract made the value public (`FHE.allowPublic` / `FHE.allowGlobal`), or `decryptForView` to read a private value.

Adds `CofheClient.decryptForTx(ctHash)`. `decryptForTx_withoutACP` still works and does the same; prefer the new name.

**@cofhe/mock-contracts**

Removes `MockThresholdNetwork.decryptForTxWithACP`, which nothing calls any more, and renames `decryptForTxWithoutACP` to `decryptForTx`.

**@cofhe/sdk**

Follows the mock contract: the SDK's copy of the mock ABI drops `decryptForTxWithACP` and calls `decryptForTx`.

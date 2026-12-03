---
'@cofhe/sdk': minor
---

Changes `decryptForTx` to never send an ACP. It now works only for a handle the contract made publicly decryptable (`FHE.allowPublic`); any other handle fails with `NotPubliclyAllowed`. The result of `decryptForTx` is published on chain, so it is meant for values that may become public. To read a private value, use `decryptForView`. [Docs](https://cofhesdk.fhenix.io/sdk/decrypt-to-tx)

`.execute()` can be called on the builder directly: `client.decryptForTx(handle).execute()`.

Deprecates `withACP(...)` and `withoutACP()` on `decryptForTx`: the calls are still accepted and have no effect. Remove them. `getACP()` and `getACPHash()` on the builder are deprecated and return `undefined`.

Deprecates the types `DecryptForTxBuilderUnset` and `DecryptForTxBuilderSelected`: both are now `DecryptForTxBuilder`.

---
'@cofhe/sdk': minor
---

Changes `decryptForTx` to never send an ACP. It now works only for a handle the contract made publicly decryptable (`FHE.allowPublic`); any other handle fails with `NotPubliclyAllowed`. The result of `decryptForTx` is published on chain, so it is meant for values that may become public. To read a private value, use `decryptForView`. [Docs](https://cofhesdk.fhenix.io/sdk/decrypt-to-tx)

`.execute()` is called on the builder directly: `client.decryptForTx(handle).execute()`.

Removes `withACP(...)`, `withoutACP()`, `getACP()`, `getACPHash()`, `setAccount(...)` and `getAccount()` from the `decryptForTx` builder: the request does not depend on an ACP or an account. Remove `.withoutACP()` and `.setAccount(...)` from your calls; `.withACP(...)` has no replacement.

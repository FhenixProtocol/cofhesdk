---
'@cofhe/sdk': minor
'@cofhe/abi': patch
---

**@cofhe/sdk**

Adds a contract-call form of `client.encryptInputs`: pass `{ abi, functionName, args }` with plain values, and `.execute()` resolves to the full argument list, ready for `writeContract`. The SDK finds the encrypted parameters in the ABI, encrypts them, and puts the hashes and the signature in their places. The form that takes `Encryptable` items is unchanged.

- New entry `@cofhe/sdk/abi` with the ABI helpers and types that were in `@cofhe/abi`.
- New type `EncryptInputsCall`.

**@cofhe/abi**

Changes the package to re-export `@cofhe/sdk/abi`, where its code now lives. The exported names are the same; nothing to change in an app.

---
'@cofhe/sdk': minor
'@cofhe/abi': patch
---

**@cofhe/sdk**

Adds `client.encryptCall`, the way to send encrypted inputs to a contract from now on: pass a contract call with plain values, `{ address, abi, functionName, args }`, and `.execute()` resolves to the same call with the encrypted values and the signature in `args`, ready for `writeContract`. The SDK finds the encrypted parameters in the ABI. The called contract is the consuming contract unless `.setConsumingContract(...)` names another. `client.encryptInputs` is unchanged and stays as the lower level, for when you need the hashes themselves.

- New entry `@cofhe/sdk/abi` with the ABI helpers and types that were in `@cofhe/abi`.
- New types `EncryptCall` and `EncryptedCall`.

**@cofhe/abi**

Changes the package to re-export `@cofhe/sdk/abi`, where its code now lives. The exported names are the same; nothing to change in an app.

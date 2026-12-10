---
'@cofhe/sdk': minor
'@cofhe/abi': minor
---

**@cofhe/sdk**

Adds `client.encryptCallArgs`, the way to send encrypted inputs to a contract from now on: pass a contract call with plain values, `{ address, abi, functionName, args }`, and `.execute()` resolves to the arguments with the encrypted values and the signature in place, ready to be the `args` of `writeContract`. The SDK finds the encrypted parameters in the ABI. The called contract is the consuming contract unless `.setConsumingContract(...)` names another. `client.encryptInputs` is unchanged and stays as the lower level, for when you need the hashes themselves.

`encryptCallArgs` handles a function whose encrypted inputs sit next to each other with one `bytes` signature parameter right after them. For any other function the compiler reports an error at `functionName` that says why and what to use instead, and the same check throws `INVALID_ARGUMENT` when the call is made. A call with nothing to encrypt is refused too.

- New entry `@cofhe/sdk/abi` with the ABI helpers and types that were in `@cofhe/abi`.
- New type `EncryptCallArgs`.

**@cofhe/abi**

Changes the package to re-export `@cofhe/sdk/abi`, where its code now lives. Imports keep working.

Changes `extractEncryptableValues` and `insertEncryptedValues` to throw a `CofheError` with code `INVALID_ARGUMENT` for a function whose encrypted inputs are not next to each other or have no `bytes` parameter right after them. Previously they threw a plain `Error` with a different message; `error.context.reason` now names the case.

**Breaking:** Changes `CofheInputArgsPreTransform` to `never` for such a function. Previously it gave an argument list the helpers rejected when called. Encrypt with `client.encryptInputs` and place the results in the arguments yourself.

**Breaking:** Removes five types that were building blocks of the other types and had no use in an app: `CofheAbiParameterToPrimitiveType`, `CofheAbiParametersToPrimitiveTypes`, `FhenixInternalTypeMap`, `FhenixInternalTypeMapUnion` and `CofheReturnTypePostTransform`. Use `CofheInputArgs` and `CofheReturnType` for the arguments and the result of a call.

---
'@cofhe/sdk': minor
'@cofhe/abi': minor
---

**@cofhe/sdk**

Adds `client.encryptCallArgs`, the way to send encrypted inputs to a contract from now on: pass a contract call, `{ address, abi, functionName, args }`, and `.execute()` resolves to the arguments with the encrypted values and the signature in place, ready to be the `args` of `writeContract`. `args` is a function that takes the proof and returns every argument, with plain values for the encrypted inputs and the proof where the contract takes it: `args: (proof) => [100n, 42n, proof]`. The SDK finds the encrypted parameters in the ABI. The called contract is the consuming contract unless `.setConsumingContract(...)` names another. `client.encryptInputs` is unchanged and stays as the lower level, for when you need the hashes themselves.

`encryptCallArgs` handles any function with encrypted inputs and a `bytes` parameter of its own for their signature, in any order. `ArgsFromProof<abi, functionName>` is the type for `args` written apart from the call, checked as fully as args written inside it. The compiler reports a function it cannot handle at `functionName` (no encrypted inputs, or no `bytes` parameter for the proof) and a proof that is missing, placed twice or placed in a parameter that is not `bytes` at `args`; the same checks throw `INVALID_ARGUMENT` when the call is made. A call with nothing to encrypt is refused too.

- New entry `@cofhe/sdk/abi` with the ABI helpers and types that were in `@cofhe/abi`.
- New types `EncryptCallArgs`, `InputProof` and `ArgsFromProof`, the type to declare `args` with when it is written apart from the call.

**@cofhe/abi**

Changes the package to re-export `@cofhe/sdk/abi`, where its code now lives. Imports keep working.

Changes `extractEncryptableValues` and `insertEncryptedValues` to throw a `CofheError` with code `INVALID_ARGUMENT` for a function whose encrypted inputs are not next to each other or have no `bytes` parameter right after them. Previously they threw a plain `Error` with a different message; `error.context.reason` now names the case.

**Breaking:** Changes `CofheInputArgsPreTransform` to `never` for such a function. Previously it gave an argument list the helpers rejected when called. Use `client.encryptCallArgs`, where you say where the signature goes, or `client.encryptInputs` and place the results yourself.

**Breaking:** Removes five types that were building blocks of the other types and had no use in an app: `CofheAbiParameterToPrimitiveType`, `CofheAbiParametersToPrimitiveTypes`, `FhenixInternalTypeMap`, `FhenixInternalTypeMapUnion` and `CofheReturnTypePostTransform`. Use `CofheInputArgs` and `CofheReturnType` for the arguments and the result of a call.

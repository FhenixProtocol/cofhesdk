---
'@cofhe/sdk': minor
---

Adds `.setAbortSignal(signal)` to `encryptInputs`, `decryptForView` and `decryptForTx`, to cancel an operation or give it a time limit. When the signal aborts, the request in flight and any wait between retries stop, and `execute()` rejects with the new `CofheErrorCode.RequestAborted` (`REQUEST_ABORTED`).

- Time limit: pass `AbortSignal.timeout(ms)`. The error has `context.timedOut: true`.
- Cancel: pass the signal of an `AbortController` and call `abort()`. The error has `context.timedOut: false`.
- In a Web Worker, a key download or a proof that has started is not stopped: `execute()` rejects at once, and the worker finishes in the background and keeps the keys for the next encryption.
- `CofheErrorCode` has a new member, so an exhaustive `switch` or `Record<CofheErrorCode, …>` over it needs a new case to compile.

Changes `decryptForView(handle, utype)` to reject, with `INVALID_UTYPE`, a `utype` of another kind (bool, address or number) than the value the handle holds. Previously the number was converted without an error. For a `euint64` handle holding `1000`:

- Read as `'bool'`, it returned `true`, as it did for any value above zero.
- Read as `'address'`, it returned `0x00000000000000000000000000000000000003e8`, the number written as an address.

A `utype` of another uint width, such as `'uint32'` for a `euint64`, is still accepted and returns the same number.

Changes `decryptForView` to reject, with `INVALID_ARGUMENT`, a handle of `0`, which is what an encrypted variable reads as before the contract first sets it. Previously `decryptForView(0n, 'uint64')` was sent to the network.

Corrects `encryptInputs(...).execute()` to fail with `ZK_VERIFY_FAILED` when the verifier's answer does not match the inputs that were sent. The answer must hold a signature and one ciphertext per input, each with a non-zero 256-bit hash and of the same type as its input. Previously a wrong answer would have been returned without an error, and the transaction that used it would have reverted on chain. For `encryptInputs([Encryptable.uint64(5n), Encryptable.bool(true)])`:

- An answer with one ciphertext would have returned `[hash, proof]`, with the proof where the second hash should be.
- An answer in the other order would have returned the bool's hash first, where the `uint64` hash should be.

Changes `encryptInputs` to send the proof again when the verifier's answer breaks off before its body arrives, whatever its HTTP status. If every attempt ends that way, the `ZK_VERIFY_FAILED` error has the `httpStatus` of the last one. Previously such an answer with a status of `400` failed at once, with no `httpStatus`.

Corrects `decryptForView` to fail with `SEAL_OUTPUT_RETURNED_NULL` when the sealed result in the network's answer is not byte arrays. Previously such an answer was handed to unsealing as it came.

Corrects `encryptInputs` to say which HTTP status it got when the download of the FHE key or the CRS fails: the error now reads `CoFHE answered HTTP 503`. Previously the same `503` was reported as a key that is "missing or not a string".

Changes `encryptInputs` so that two encryptions that start together share one download of the FHE key and the CRS, unless one of them has an abort signal. Previously each downloaded its own copy.

Changes `encryptInputs`, `decryptForView`, `decryptForTx` and `verifyDecryptResult` to reject, with `INVALID_ARGUMENT`, a handle that is not a 256-bit unsigned integer. Previously `'abc'` failed with a `SyntaxError`.

Changes `client.acp.removeACP` and `client.acp.removeActiveACP` to return `void`, as their type has always said. Previously they returned a promise.

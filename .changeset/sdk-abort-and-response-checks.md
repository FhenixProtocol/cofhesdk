---
'@cofhe/sdk': minor
---

Adds `.setAbortSignal(signal)` to `encryptInputs`, `decryptForView` and `decryptForTx`: aborting the signal cancels the request in flight, ends a wait between retries, and rejects `execute()` with the new `CofheErrorCode.RequestAborted` (`REQUEST_ABORTED`). Pass `AbortSignal.timeout(ms)` to bound an operation, or an `AbortController`'s signal to cancel it. `error.context.timedOut` tells the two apart. A new member of `CofheErrorCode` can break an exhaustive `switch` or `Record<CofheErrorCode, …>` at compile time.

Changes `decryptForView(handle, utype)` to reject, with `INVALID_UTYPE`, a `utype` of another shape than the value the handle holds. Previously a `euint64` handle read as `'bool'` returned `true` for any value above zero, and one read as `'address'` returned the number as an address. A different uint width is still accepted.

Corrects `encryptInputs(...).execute()` to fail with `ZK_VERIFY_FAILED` when the verifier's answer is not one ciphertext per input, each of the type its input was encrypted as, or lacks a field. Previously the answer was returned as it came, so a short or reordered one gave hashes typed as the wrong inputs and only failed as a revert on chain.

Corrects `decryptForView` to fail with `SEAL_OUTPUT_RETURNED_NULL` when the sealed result in the network's answer is not byte arrays. Previously such an answer was handed to unsealing as it came.

Corrects `encryptInputs` to report an error status from the key server as one. Previously a `503` while fetching the FHE key or the CRS was reported as a key that is "missing or not a string". Two encryptions that start together now share one key download.

Changes `encryptInputs`, `decryptForView`, `decryptForTx` and `verifyDecryptResult` to reject, with `INVALID_ARGUMENT`, a handle that is not a 256-bit unsigned integer. Previously `'abc'` failed with a `SyntaxError`.

Changes `client.acp.removeACP` and `client.acp.removeActiveACP` to return `void`, as their type has always said. Previously they returned a promise.

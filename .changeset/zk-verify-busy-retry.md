---
'@cofhe/sdk': patch
---

Corrects `encryptInputs` to send the proof to the verifier again when the verifier has a temporary failure: any 5xx answer except 500, or a network error. It retries up to three times, with random waits of up to 1 s, 2 s and 4 s, and starts no new attempt after 30 s. Previously one temporary failure failed the whole encrypt with `ZK_VERIFY_FAILED` and the generated proof was thrown away. If your app wraps `encryptInputs` in its own retry, remove it, or the two retries multiply.

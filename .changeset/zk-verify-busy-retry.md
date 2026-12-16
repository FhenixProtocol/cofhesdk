---
'@cofhe/sdk': patch
---

Corrects `encryptInputs` to send the proof again, up to three times within 30 s, when the verifier has a temporary failure (any 5xx except 500, or a network error). Previously one such failure threw `ZK_VERIFY_FAILED` and the proof was lost; remove any retry you wrap around `encryptInputs`.

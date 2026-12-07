---
'@cofhe/sdk': patch
---

Corrects `encryptInputs` to leave the values being encrypted out of a `ZK_PACK_FAILED` error. Previously a batch over the 2048-bit limit (17 `Encryptable.uint128` inputs) put every plaintext in `context`, so `error.toString()` and `serialize()` wrote them to logs.

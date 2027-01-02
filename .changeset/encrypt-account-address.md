---
'@cofhe/sdk': patch
---

Corrects `encryptInputs` to reject an account set with `setAccount` that is not an address, with `INVALID_ARGUMENT`, before any proving. Previously `setAccount('0x123')` ran the whole proof and then failed with `ZK_VERIFY_FAILED`, and a 32-byte value was accepted.

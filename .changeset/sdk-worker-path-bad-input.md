---
'@cofhe/sdk': patch
---

Corrects `encryptInputs` to reject an invalid input on the Web Worker path without falling back to the page's thread. Previously `Encryptable.uint8(256n)` started TFHE on the page, wrote the FHE key and CRS (about 8 MB) to `fheKeyStorage` and reported a worker failure before failing with the same error.

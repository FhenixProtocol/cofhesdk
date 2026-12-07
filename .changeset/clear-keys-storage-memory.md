---
'@cofhe/sdk': patch
---

Corrects `clearKeysStorage` on `createKeysStore` to also clear the keys held in memory. Previously `getFheKey` still returned the cleared key, the next `setFheKey` or `setCrs` wrote it back to storage, and on Node a key set right after the clear could be lost from the file.

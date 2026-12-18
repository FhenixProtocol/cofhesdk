---
'@cofhe/sdk': patch
---

Corrects the default Node `fheKeyStorage` to drop a removed value from its in-memory fallback. Previously, when the home directory was not writable, `removeItem` left the value in memory and the next `getItem` in the same process still returned it.

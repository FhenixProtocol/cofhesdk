---
'@cofhe/sdk': patch
---

Node storage's `removeItem` now also drops a value it kept in memory because the filesystem was unavailable (for example a read-only or missing `HOME`). The memory copy used to survive the removal, so cleared FHE keys came back on the next read in the same process.

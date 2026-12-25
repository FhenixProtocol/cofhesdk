---
'@cofhe/sdk': patch
---

Waits for a block timestamp past `revokeAllAt(issuer)` before choosing the default `revokerData` when creating an ACP right after `revokeAllExisting()`, so the newly created permit is neither permanently disabled nor future-dated.

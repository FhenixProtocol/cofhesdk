---
'@cofhe/sdk': patch
---

Bumps default `revokerData` past `revokeAllAt(issuer)` when creating an ACP right after `revokeAllExisting()`, so the newly created permit is not permanently disabled.

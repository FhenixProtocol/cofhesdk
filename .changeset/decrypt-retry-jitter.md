---
'@cofhe/sdk': patch
---

Changes `decryptForView` and `decryptForTx` to wait a random, growing time between retries while the result is not ready: about 1 s at first, up to about 10 s. Previously every client retried every 1 s in step; `onPoll` now reports each wait in `intervalMs`.

---
'@cofhe/sdk': patch
---

Changes `decryptForView` and `decryptForTx` to wait a random time between retries while the result is not ready (0.5–1 s at first, then 1–2 s), and `onPoll` to report each wait in `intervalMs`. Previously every retry waited exactly 1 s and `intervalMs` was always `1000`.

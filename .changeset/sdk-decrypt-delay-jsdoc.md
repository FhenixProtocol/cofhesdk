---
'@cofhe/sdk': patch
---

Corrects the JSDoc of `mocks.decryptDelay` in `CofheConfig` to state its real default, 0ms on every platform, and that it applies to both `decryptForView` and `decryptForTx`. Previously it said the default was 1000ms on web. No behaviour changes.

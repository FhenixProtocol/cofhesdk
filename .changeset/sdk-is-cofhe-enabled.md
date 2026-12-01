---
'@cofhe/sdk': minor
'@cofhe/react': patch
---

Adds `isCofheEnabled(publicClient, chainId?)` to `@cofhe/sdk`: it reads `TaskManager.isEnabled()` on the chain's Task Manager. `useCofheEnabled` in `@cofhe/react/internal` is now a thin wrapper around it, and returns a plain query result.

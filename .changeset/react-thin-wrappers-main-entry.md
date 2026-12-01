---
'@cofhe/react': minor
---

Adds `useCofheEnabled` and `useCofheTaskManagerAddress` to `@cofhe/react`. Each wraps one `@cofhe/sdk` function (`isCofheEnabled`, `getTaskManagerAddress`) and takes the client and chain from the provider. They are no longer exported from `@cofhe/react/internal`.

---
'@cofhe/react': patch
---

`useCofheReadContractAndDecrypt` (from `@cofhe/react/internal`) is deprecated. Use `useCofheReadContract` and pass its `data` to `useCofheDecrypt` as `input`; the decrypt result reports `isUninitialized` (this hook's `isKnownZero`) and `isOutOfScope`. The hook keeps working and will be removed in a future major version.

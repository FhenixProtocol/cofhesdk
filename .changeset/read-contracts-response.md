---
'@cofhe/react': patch
---

Each element of `useCofheReadContracts(...).data` now has a `status`: `{ status: 'success', result }` or `{ status: 'failure', error }`, to align with similar packages. Checking `status` narrows the element, so a success always has its `result` and a failure always has its `error`. Reading `result` and `error` without checking `status` works as before.

The type of one element is now `CofheReadContractsResponse`. `CofheReadContractsItem` keeps working and is deprecated.

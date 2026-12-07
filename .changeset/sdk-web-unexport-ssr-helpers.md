---
'@cofhe/sdk': minor
---

**Breaking:** Removes `areWorkersAvailable` from `@cofhe/sdk/web`. For your own check use `typeof Worker !== 'undefined'`.

**Breaking:** Renames `createSsrStorage` to `createNoOpStorage` and marks it `@internal`, together with `hasDOM`. Both stay exported for `@cofhe/react` but are not a supported API. `createCofheConfig` already picks the no-op storage when there is no DOM; for your own check use `typeof window !== 'undefined'`.

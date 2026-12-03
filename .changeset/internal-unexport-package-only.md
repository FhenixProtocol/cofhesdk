---
'@cofhe/react': patch
---

`CofheProviderProps` (the props of `CofheProvider`), `CofheDecryptMeta` (the `meta` field of `UseCofheDecryptParameters`) and the types of the `invalidates` option of `useCofheWriteContract` (`CofheWriteInvalidates`, `CofheReadInvalidationDescriptor`, `InvalidationContextQueryFilters`) are now exported from the main entry.

`@cofhe/react/internal` no longer exports names that only the package itself used. Five were used only by the package tests: `constructCofheReadContractQueryForInvalidation`, `findMatchingInvalidationContext`, `invalidateQueriesWithContext`, `useInvalidationContextStore`, `useCofheACPScope`. `useCofheWalletClient` is gone too: read `walletClient` from `useCofheConnection()`. `createCofheClient` was a re-export of the SDK function: import it from `@cofhe/sdk/web`. Fourteen were used only by code inside the package: `asCofhePublicClient`, `asCofheWalletClient`, `maybeWaitUntilRpcAware`, `maybeWaitUntilRpcAwareAndReadContract`, `resolveReceiptBlockHash`, `withInvalidationContext`, `transactionMatchesToken`, `useCofheAutoConnect`, `useCofhePublicClient`, `useCofheToken`, and the types `CofheContextValue`, `CofheQueryMeta`, `Erc20Pair`, `UnshieldClaimsSummary`. The code is unchanged. `@cofhe/react/internal` is not a supported entry.

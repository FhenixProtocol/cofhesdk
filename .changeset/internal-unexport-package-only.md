---
'@cofhe/react': patch
---

`CofheProviderProps` (the props of `CofheProvider`) and `CofheDecryptMeta` (the `meta` field of `UseCofheDecryptParameters`) are now exported from the main entry.

`@cofhe/react/internal` no longer exports 14 names that only code inside the package used: `asCofhePublicClient`, `asCofheWalletClient`, `maybeWaitUntilRpcAware`, `maybeWaitUntilRpcAwareAndReadContract`, `resolveReceiptBlockHash`, `withInvalidationContext`, `transactionMatchesToken`, `useCofheAutoConnect`, `useCofhePublicClient`, `useCofheToken`, and the types `CofheContextValue`, `CofheQueryMeta`, `Erc20Pair`, `UnshieldClaimsSummary`. The code is unchanged. `@cofhe/react/internal` is not a supported entry.

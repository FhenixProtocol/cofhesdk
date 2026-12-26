---
'@cofhe/react': patch
---

Removes 10 exports from `@cofhe/react/internal` that only the package's own UI used: `FheTypesList` (still exported from `@cofhe/react/ui`), `getBlockExplorerAddressUrl`, `getBlockExplorerTokenUrl`, `getPublicSymbol`, `quantizeAmount`, `useCoingeckoUsdPrice`, `useCoingeckoContractMarketChartRange`, `useCofheNavigateToCreateACP`, `useResolvedCofheToken` and `getCofheTokenClaimUnshieldedCallArgs`.

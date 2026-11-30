---
'@cofhe/react': patch
---

Removes 33 exports from `@cofhe/react/internal` that nothing outside the package used: option and result types of internal hooks, the Coingecko input types, `tryAsCofhePublicClient`, `tryAsCofheWalletClient`, `useCofheEnabled`, `useTransactionReceiptsByHash`, `scaleAmount`, `getBlockExplorerUrl` and `isEthPair`.

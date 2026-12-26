---
'@cofhe/react': patch
---

Removes 32 exports from `@cofhe/react/internal` that nothing outside the package used: option and result types of internal hooks, the Coingecko input types, `tryAsCofhePublicClient`, `tryAsCofheWalletClient`, `useTransactionReceiptsByHash`, `scaleAmount`, `getBlockExplorerUrl` and `isEthPair`.

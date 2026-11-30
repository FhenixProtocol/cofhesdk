// Not a supported API: these exports may change or be removed in any release.
// The package's own UI is built on them. The supported entry point is `@cofhe/react`.

// Providers

// Hooks
export {
  ETH_ADDRESS_LOWERCASE,
  getCofheTokenClaimUnshieldedCallArgs,
  useCofheAllACPs,
  useCofheToken,
  useResolvedCofheToken,
  useCoingeckoContractMarketChartRange,
  useCoingeckoUsdPrice,
  useTransactionReceiptsByHash,
  type ClaimableAmountByTokenAddress,
  type CoingeckoMarketChartPoint,
  type Erc20Pair,
  type UnshieldClaim,
  type UnshieldClaimsSummary,
  type UnshieldClaimsSummaryByTokenAddress,
  type UseCoingeckoContractMarketChartRangeInput,
  type UseCoingeckoContractMarketChartRangeOptions,
  type UseCoingeckoUsdPriceInput,
  type UseCoingeckoUsdPriceOptions,
  type UseCofheTokenTransactionsInput,
  type UseCofheTokenTransactionsResult,
  type UseTransactionReceiptsByHashInput,
} from '@/hooks/index';

export { useCofheEncryptAndWriteContract } from '@/hooks/useCofheEncryptAndWriteContract';

export {
  useCofheShareOnChain,
  useCofheImportShared,
  useCofheRemoveShare,
  useCofheRevokeACP,
} from '@/hooks/acps/useOnChainSharing';
export {
  useCofheShareLabels,
  type CofheShareLabel,
  type UseCofheShareLabelsResult,
} from '@/hooks/acps/useCofheShareLabels';

// Utils
export {
  FheTypesList,
  getBlockExplorerAddressUrl,
  getBlockExplorerTokenUrl,
  getBlockExplorerUrl,
  isEthPair,
} from './utils/index';

// Stores

export { transactionMatchesToken } from './stores/transactionStore';

// Types

export { useCofheNavigateToCreateACP } from '@/hooks/acps/useCofheNavigateToCreateACP';

export { getPublicSymbol } from './types/token';
export { scaleAmount, quantizeAmount } from './utils/format';

export type { UseCofheDecryptionActivityOptions } from '@/hooks/useCofheDecryptionActivity';

// Thin accessors and setup helpers

export { createCofheClient } from '@cofhe/sdk/web';
export { useCofheEnabled, useCofhePublicClient, useCofheWalletClient } from '@/hooks/index';
export { useCofheAutoConnect } from '@/hooks/useCofheAutoConnect';
export { useCofheACPScope, type CofheACPScopeValue } from '@/hooks/useCofheACPScope';
export type {
  CofheReactLogger,
  CofheReactLoggerMethod,
  CofheConfigWithReact as CofhesdkConfigWithReact,
} from './config';
export type { CofheClientConfig, CofheContextValue } from './types/index';
export type { CofheDecryptMeta, CofheQueryMeta } from './meta';

// Type bridges for apps whose viem version differs from this package's
export {
  asCofhePublicClient,
  tryAsCofhePublicClient,
  asCofheWalletClient,
  tryAsCofheWalletClient,
} from './utils/viemClientBridge';
export type {
  PublicClientLike as CofhePublicClientLike,
  WalletClientLike as CofheWalletClientLike,
} from './utils/viemClientBridge';

// What the read and write hooks use to keep reads fresh after a write
export { constructCofheReadContractQueryForInvalidation } from '@/hooks/useCofheReadContract';
export {
  invalidateQueriesWithContext,
  withInvalidationContext,
  findMatchingInvalidationContext,
  type InvalidationContextQueryFilters,
  type QueryFunctionWithInvalidationContext,
} from './utils/invalidationContext';
export {
  maybeWaitUntilRpcAware,
  maybeWaitUntilRpcAwareAndReadContract,
  type WaitUntilRpcAwareAndReadContractOptions,
  type ReadContractResult,
} from './utils/waitUntilRpcAwareAndReadContract';
export { resolveReceiptBlockHash } from './utils/resolveReceiptBlockHash';
export { useInvalidationContextStore, type InvalidationContextEntry } from './stores/invalidationContextStore';

// Option and result types of the hooks in the main entry
export type { CofheProviderProps } from './types/index';
export type { CofheACPInput } from '@/hooks/useCofheACPScope';

export type {
  CofheReadContractsEntry,
  CofheReadContractsEntries,
  CofheReadContractsEntryResult,
} from '@/hooks/useCofheReadContracts';

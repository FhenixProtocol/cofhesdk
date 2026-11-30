// Not a supported API: these exports may change or be removed in any release.
// The package's own UI is built on them. The supported entry point is `@cofhe/react`.

// Providers

// Hooks
export {
  ETH_ADDRESS_LOWERCASE,
  getCofheTokenClaimUnshieldedCallArgs,
  getCofheTokenShieldCallArgs,
  getCofheTokenUnshieldCallArgs,
  useCofheAllACPs,
  useCofheTaskManagerAddress,
  useCofheStatuses,
  useCofheTokenClaimable,
  useCofheTokenClaims,
  useCofheTokenApprove,
  useCofheTokenClaimUnshielded,
  useCofheTokenDecryptedBalance,
  useCofheTokenPublicBalance,
  useCofheTokenLists,
  useCofheToken,
  useKnownCofheToken,
  useCofheTokens,
  useCofheTokensClaimable,
  useCofheTokenShield,
  useCofheTokensWithExistingEncryptedBalances,
  useCofheTokenTransactions,
  useCofheTokenTransfer,
  useResolvedCofheToken,
  useCofheTransactions,
  addCofheTransaction,
  useCofheTokenUnshield,
  useCoingeckoContractMarketChartRange,
  useCoingeckoUsdPrice,
  useTokenAllowance,
  useTokensWithPublicBalances,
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
  type AddCofheTransactionInput,
} from '@/hooks/index';

export { useCofheEncryptAndWriteContract } from '@/hooks/useCofheEncryptAndWriteContract';
export { useCofheReadContractAndDecrypt } from '@/hooks/useCofheReadContractAndDecrypt';

export {
  useCofheIncomingShares,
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
  formatRelativeTime,
  getBlockExplorerAddressUrl,
  getBlockExplorerTokenUrl,
  getBlockExplorerTxUrl,
  getBlockExplorerUrl,
  isEthPair,
  isWrappedEthToken,
  truncateHash,
} from './utils/index';

// Stores
export { useCustomTokensStore } from './stores/customTokensStore';

export {
  actionToString,
  isCustomTransactionActionType,
  statusToString,
  transactionMatchesToken,
  TransactionActionType,
  TransactionStatus,
  useTransactionStore,
  type Transaction,
  type BuiltInTransactionActionType,
  type CustomTransactionActionType,
  type JsonValue,
  type NewTransaction,
  type TransactionActionString,
  type TransactionStatusString,
  type TransactionStore,
} from './stores/transactionStore';

// Types
export type { TransactionRenderer, TransactionRendererProps, TransactionRenderers } from './types/index';

export { useCofheNavigateToCreateACP } from '@/hooks/acps/useCofheNavigateToCreateACP';

export { CofheFloatingButtonProvider, sortCofheStatuses } from './components/index';
export { COFHE_STATUS_IDS, CofheStatusActionIntents } from './components/CofheFloatingButton/types';

export type { CofheStatus, CofheStatusActionIntent, CofheStatusId } from './components/CofheFloatingButton/types';
export type { ConfidentialToken } from './types/token';
export { getConfidentialDecimals, getPublicDecimals, getPublicSymbol } from './types/token';
export { scaleAmount, quantizeAmount } from './utils/format';

export { useCofheDecryptionActivity } from '@/hooks/useCofheDecryptionActivity';
export type {
  DecryptionActivityRow,
  DecryptionActivityResult,
  DecryptionActivityCategory,
  UseCofheDecryptionActivityOptions,
  FetchStageState,
  DecryptStageState,
  ACPState,
} from '@/hooks/useCofheDecryptionActivity';

export { useInternalQueryClient } from './providers/index';

// Thin accessors and setup helpers
export { useCofheContext } from './providers/index';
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
export type { UseCofheReadContractResult, UseCofheReadContractQueryOptions } from '@/hooks/useCofheReadContract';
export type {
  CofheReadContractsContract,
  CofheReadContractsData,
  CofheReadContractsEntry,
  CofheReadContractsEntries,
  CofheReadContractsEntryResult,
  UseCofheReadContractsResult,
  UseCofheReadContractsQueryOptions,
} from '@/hooks/useCofheReadContracts';
export type {
  useCofheWriteContractOptions,
  CofheWriteInvalidates,
  CofheReadInvalidationDescriptor,
} from '@/hooks/useCofheWriteContract';

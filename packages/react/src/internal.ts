// Not a supported API: these exports may change or be removed in any release.
// The package's own UI is built on them. The supported entry point is `@cofhe/react`.

// Providers

// Hooks
export {
  ETH_ADDRESS_LOWERCASE,
  getCofheTokenShieldCallArgs,
  getCofheTokenUnshieldCallArgs,
  useCofheAllACPs,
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
  useCofheTransactions,
  addCofheTransaction,
  useCofheTokenUnshield,
  useTokenAllowance,
  useTokensWithPublicBalances,
  type Erc20Pair,
  type UnshieldClaimsSummary,
  type AddCofheTransactionInput,
} from '@/hooks/index';

export { useCofheEncryptAndWriteContract } from '@/hooks/useCofheEncryptAndWriteContract';
export { useCofheReadContractAndDecrypt } from '@/hooks/useCofheReadContractAndDecrypt';

export { type CofheShareLabel, type UseCofheShareLabelsResult } from '@/hooks/acps/useCofheShareLabels';

// Utils
export { formatRelativeTime, getBlockExplorerTxUrl, isWrappedEthToken, truncateHash } from './utils/index';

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

export { CofheFloatingButtonProvider, sortCofheStatuses } from './components/index';
export { COFHE_STATUS_IDS, CofheStatusActionIntents } from './components/CofheFloatingButton/types';

export type { CofheStatus, CofheStatusActionIntent, CofheStatusId } from './components/CofheFloatingButton/types';
export type { ConfidentialToken } from './types/token';
export { getConfidentialDecimals, getPublicDecimals } from './types/token';

export { useCofheDecryptionActivity } from '@/hooks/useCofheDecryptionActivity';
export type {
  DecryptionActivityRow,
  DecryptionActivityResult,
  DecryptionActivityCategory,
  FetchStageState,
  DecryptStageState,
  ACPState,
} from '@/hooks/useCofheDecryptionActivity';

export { useInternalQueryClient } from './providers/index';

// Thin accessors and setup helpers
export { useCofheContext } from './providers/index';
export { createCofheClient } from '@cofhe/sdk/web';
export { useCofhePublicClient, useCofheWalletClient } from '@/hooks/index';
export { useCofheAutoConnect } from '@/hooks/useCofheAutoConnect';
export { useCofheACPScope } from '@/hooks/useCofheACPScope';
export type { CofheContextValue } from './types/index';
export type { CofheDecryptMeta, CofheQueryMeta } from './meta';

// Type bridges for apps whose viem version differs from this package's
export { asCofhePublicClient, asCofheWalletClient } from './utils/viemClientBridge';

// What the read and write hooks use to keep reads fresh after a write
export { constructCofheReadContractQueryForInvalidation } from '@/hooks/useCofheReadContract';
export {
  invalidateQueriesWithContext,
  withInvalidationContext,
  findMatchingInvalidationContext,
  type InvalidationContextQueryFilters,
} from './utils/invalidationContext';
export {
  maybeWaitUntilRpcAware,
  maybeWaitUntilRpcAwareAndReadContract,
} from './utils/waitUntilRpcAwareAndReadContract';
export { resolveReceiptBlockHash } from './utils/resolveReceiptBlockHash';
export { useInvalidationContextStore } from './stores/invalidationContextStore';

// Option and result types of the hooks in the main entry. The main entry exports them now, some
// under a new name (`Use<Hook>Parameters`, `Use<Hook>ReturnType`); the old names are deprecated.
export type { CofheProviderProps } from './types/index';
export type { CofheACPInput } from '@/hooks/useCofheACPScope';
export type { UseCofheReadContractResult, UseCofheReadContractQueryOptions } from '@/hooks/useCofheReadContract';
export type {
  CofheReadContractsContract,
  CofheReadContractsData,
  UseCofheReadContractsResult,
  UseCofheReadContractsQueryOptions,
} from '@/hooks/useCofheReadContracts';
export type {
  useCofheWriteContractOptions,
  CofheWriteInvalidates,
  CofheReadInvalidationDescriptor,
} from '@/hooks/useCofheWriteContract';

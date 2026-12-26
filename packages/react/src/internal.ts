// Not a supported API: these exports may change or be removed in any release.
// The package's own UI is built on them. The supported entry point is `@cofhe/react`.

// Providers

// Hooks
export {
  ETH_ADDRESS_LOWERCASE,
  getCofheTokenShieldCallArgs,
  getCofheTokenUnshieldCallArgs,
  useCofheAllACPs,
  useCofheTokenClaimable,
  useCofheTokenClaims,
  useCofheTokenApprove,
  useCofheTokenClaimUnshielded,
  useCofheTokenDecryptedBalance,
  useCofheTokenPublicBalance,
  useCofheTokenLists,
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
  type AddCofheTransactionInput,
} from '@/hooks/index';

export { useCofheReadContractAndDecrypt } from '@/hooks/useCofheReadContractAndDecrypt';

export { type UseCofheShareLabelsResult } from '@/hooks/acps/useCofheShareLabels';

// Utils
export { formatRelativeTime, getBlockExplorerTxUrl, isWrappedEthToken, truncateHash } from './utils/index';

// Stores
export { useCustomTokensStore } from './stores/customTokensStore';

export {
  actionToString,
  isCustomTransactionActionType,
  statusToString,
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

// Types of the read and write hooks that the main entry does not export: two building blocks of
// `useCofheReadContracts`, and the former names of types the main entry now exports as
// `Use<Hook>Parameters` and `Use<Hook>ReturnType`.
export type { UseCofheReadContractResult } from '@/hooks/useCofheReadContract';
export type {
  CofheReadContractsContract,
  CofheReadContractsData,
  UseCofheReadContractsResult,
} from '@/hooks/useCofheReadContracts';
export type { useCofheWriteContractOptions } from '@/hooks/useCofheWriteContract';

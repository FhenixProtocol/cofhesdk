// The supported entry point: the provider, the client, and the primitives an app combines by
// itself. Everything else is in `@cofhe/react/internal`, which is not a supported API.
//
// Only the types an app has to name are exported here. The option and result types of the hooks
// are inferred at the call, and are in `@cofhe/react/internal` for code that needs to spell them.

// Setup
export { CofheProvider } from './providers/index';
export { createCofheConfig } from './config';

// Client and connection
export { useCofheClient, useCofheConnection } from '@/hooks/index';

// Encrypt and decrypt
export { useCofheEncrypt } from '@/hooks/index';
export { useCofheDecrypt } from '@/hooks/useCofheDecrypt';

// Read contracts
export { useCofheReadContract } from '@/hooks/useCofheReadContract';
export { useCofheReadContracts, type CofheReadContractsItem } from '@/hooks/useCofheReadContracts';

// Write contracts. The `invalidates` option refetches the named reads once the write is mined.
export { useCofheSimulateWriteContract, useCofheWriteContract } from '@/hooks/index';
export { type CofheWriteInvalidationTarget } from '@/hooks/useCofheWriteContract';

// ACPs
export { useCofheACPs, useCofheActiveACP, useCofheRemoveACP, useCofheSelectACP } from '@/hooks/index';
export { useCofheCreateACP } from '@/hooks/acps/useCofheCreateACP';
export { CofheACPScope, useCofheACPStatus, type CofheACPStatus } from '@/hooks/useCofheACPScope';

// ---------------------------------------------------------------------------------------------
// Under review: exports with known usage outside this package that are not part of the minimal
// set above. Each needs a decision: keep it in this entry, or move it back to
// `@cofhe/react/internal`.
// ---------------------------------------------------------------------------------------------

// Tokens
export {
  useCofheTokenApprove,
  useCofheTokenClaimable,
  useCofheTokenClaims,
  useCofheTokenClaimUnshielded,
  useCofheTokenDecryptedBalance,
  useCofheTokenPublicBalance,
  useCofheTokens,
  useCofheTokensClaimable,
  useCofheTokenShield,
  useCofheTokensWithExistingEncryptedBalances,
  useCofheTokenTransactions,
  useCofheTokenTransfer,
  useCofheTokenUnshield,
  useKnownCofheToken,
  useTokenAllowance,
  useTokensWithPublicBalances,
} from '@/hooks/index';
export { useCustomTokensStore } from './stores/customTokensStore';

// Transactions and activity
export { useCofheTransactions } from '@/hooks/index';
export { useTransactionStore } from './stores/transactionStore';
export { useCofheDecryptionActivity } from '@/hooks/useCofheDecryptionActivity';

// Other
export { useCofheStatuses, useCofheTaskManagerAddress } from '@/hooks/index';
export { useCofheIncomingShares } from '@/hooks/acps/useOnChainSharing';
export { useCofheReadContractAndDecrypt } from '@/hooks/useCofheReadContractAndDecrypt';
export { useCofheContext, useInternalQueryClient } from './providers/index';

// Functions and constants used with the hooks above
export { COFHE_STATUS_IDS, CofheStatusActionIntents } from './components/CofheFloatingButton/types';
export { CofheFloatingButtonProvider, sortCofheStatuses } from './components/index';
export {
  TransactionActionType,
  TransactionStatus,
  actionToString,
  isCustomTransactionActionType,
  statusToString,
} from './stores/transactionStore';
export {
  addCofheTransaction,
  getCofheTokenShieldCallArgs,
  getCofheTokenUnshieldCallArgs,
  useCofheTokenLists,
} from '@/hooks/index';
export { formatRelativeTime, getBlockExplorerTxUrl, isWrappedEthToken, truncateHash } from './utils/index';
export { getConfidentialDecimals, getPublicDecimals } from './types/token';

// Types used with the hooks above
export type {
  ACPState,
  DecryptStageState,
  DecryptionActivityCategory,
  DecryptionActivityResult,
  DecryptionActivityRow,
  FetchStageState,
} from '@/hooks/useCofheDecryptionActivity';
export type { AddCofheTransactionInput } from '@/hooks/index';
export type {
  BuiltInTransactionActionType,
  CustomTransactionActionType,
  JsonValue,
  NewTransaction,
  Transaction,
  TransactionActionString,
  TransactionStatusString,
  TransactionStore,
} from './stores/transactionStore';
export type {
  CofheReadContractsContract,
  CofheReadContractsData,
  UseCofheReadContractsQueryOptions,
  UseCofheReadContractsResult,
} from '@/hooks/useCofheReadContracts';
export type {
  CofheReadInvalidationDescriptor,
  CofheWriteInvalidates,
  useCofheWriteContractOptions,
} from '@/hooks/useCofheWriteContract';
export type { CofheStatus, CofheStatusActionIntent, CofheStatusId } from './components/CofheFloatingButton/types';
export type { ConfidentialToken } from './types/token';
export type { TransactionRenderer, TransactionRendererProps, TransactionRenderers } from './types/index';
export type { UseCofheReadContractQueryOptions, UseCofheReadContractResult } from '@/hooks/useCofheReadContract';

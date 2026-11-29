// The supported entry point: the provider, the client, and the primitives an app combines by
// itself. Tokens, transactions, prices, sharing and statuses are in `@cofhe/react/internal`,
// which is not a supported API.

// Provider, config and client
export { CofheProvider, useCofheContext } from './providers/index';
export { createCofheConfig } from './config';
export { createCofheClient } from '@cofhe/sdk/web';
export type {
  CofheReactLogger,
  CofheReactLoggerMethod,
  CofheConfigWithReact as CofhesdkConfigWithReact,
} from './config';
export type { CofheClientConfig, CofheContextValue, CofheProviderProps } from './types/index';

// Connection
export {
  useCofheClient,
  useCofheConnection,
  useCofheEnabled,
  useCofhePublicClient,
  useCofheWalletClient,
} from '@/hooks/index';
export { useCofheAutoConnect } from '@/hooks/useCofheAutoConnect';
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

// Encrypt and decrypt
export { useCofheEncrypt } from '@/hooks/index';
export { useCofheDecrypt } from '@/hooks/useCofheDecrypt';
export type { CofheDecryptMeta, CofheQueryMeta } from './meta';

// Read and write contracts
export {
  useCofheReadContract,
  constructCofheReadContractQueryForInvalidation,
  type UseCofheReadContractResult,
  type UseCofheReadContractQueryOptions,
} from '@/hooks/useCofheReadContract';
export {
  useCofheReadContracts,
  type CofheReadContractsContract,
  type CofheReadContractsItem,
  type CofheReadContractsData,
  type CofheReadContractsEntry,
  type CofheReadContractsEntries,
  type CofheReadContractsEntryResult,
  type UseCofheReadContractsResult,
  type UseCofheReadContractsQueryOptions,
} from '@/hooks/useCofheReadContracts';
export { useCofheSimulateWriteContract, useCofheWriteContract } from '@/hooks/index';
export {
  type useCofheWriteContractOptions,
  type CofheWriteInvalidationTarget,
  type CofheWriteInvalidates,
  type CofheReadInvalidationDescriptor,
} from '@/hooks/useCofheWriteContract';

// ACPs: create, choose, remove
export { useCofheACPs, useCofheActiveACP, useCofheRemoveACP, useCofheSelectACP } from '@/hooks/index';
export { useCofheCreateACP } from '@/hooks/acps/useCofheCreateACP';
export {
  CofheACPScope,
  useCofheACPScope,
  useCofheACPStatus,
  type CofheACPInput,
  type CofheACPScopeValue,
  type CofheACPStatus,
} from '@/hooks/useCofheACPScope';

// Invalidation building blocks: what a hand-written read needs to stay fresh after a write.
// The read and write hooks above use the same store, so an invalidation registered through
// either is honoured by both.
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

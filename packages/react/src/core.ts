// The minimal entry point: the provider, the client, and the primitives an app combines by
// itself. Everything here is also exported from the main entry. Tokens, transactions, prices,
// sharing and the UI are only in the main entry or in `@cofhe/react/ui`.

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
export type { ReadContractResult } from './utils/waitUntilRpcAwareAndReadContract';

// ACPs: create, choose, remove
export { useCofheACPs, useCofheActiveACP, useCofheRemoveACP, useCofheSelectACP } from '@/hooks/index';
export { useCofheCreateACP } from '@/hooks/acps/useCofheCreateACP';
export { useCofheACPStatus, type CofheACPStatus } from '@/hooks/useCofheACPScope';

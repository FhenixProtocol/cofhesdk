// The supported entry point: the provider, the client, and the primitives an app combines by
// itself. Everything else is in `@cofhe/react/internal`, which is not a supported API.

// Setup
export { CofheProvider } from './providers/index';
export { createCofheConfig } from './config';
export type { CofheProviderProps } from './types/index';

// Client and connection
export { useCofheClient, useCofheConnection } from '@/hooks/index';

// Encrypt and decrypt
export { useCofheEncrypt } from '@/hooks/index';
export { useCofheDecrypt } from '@/hooks/useCofheDecrypt';

// Read contracts
export {
  useCofheReadContract,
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

// Write contracts. The `invalidates` option refetches the named reads once the write is mined.
export { useCofheSimulateWriteContract, useCofheWriteContract } from '@/hooks/index';
export {
  type useCofheWriteContractOptions,
  type CofheWriteInvalidationTarget,
  type CofheWriteInvalidates,
  type CofheReadInvalidationDescriptor,
} from '@/hooks/useCofheWriteContract';

// ACPs
export { useCofheACPs, useCofheActiveACP, useCofheRemoveACP, useCofheSelectACP } from '@/hooks/index';
export { useCofheCreateACP } from '@/hooks/acps/useCofheCreateACP';
export { CofheACPScope, useCofheACPStatus, type CofheACPInput, type CofheACPStatus } from '@/hooks/useCofheACPScope';

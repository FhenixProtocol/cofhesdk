// The supported entry point: the provider, the client, and the primitives an app combines by
// itself. Everything else is in `@cofhe/react/internal`, which is not a supported API.
//
// Every hook here exports the types of what it takes and returns, named after the hook:
// - `Use<Hook>Parameters`: its first argument (left out when the hook takes none or a plain value);
// - `Use<Hook>QueryOptions` / `Use<Hook>Options`: its second argument, where there is one;
// - `Use<Hook>Variables`: what the mutation it returns is called with;
// - `Use<Hook>ReturnType`: what it returns.
// `src/api-surface/publicExports.test.ts` fails when a hook is exported without its return type.

// Setup
export { CofheProvider } from './providers/index';
export { type CofheProviderProps } from './types/index';
export { createCofheConfig } from './config';

// Client and connection
export { useCofheClient, useCofheConnection } from '@/hooks/index';
export { type UseCofheClientReturnType } from '@/hooks/useCofheClient';
export { type UseCofheConnectionReturnType } from '@/hooks/useCofheConnection';

// Encrypt and decrypt
export { useCofheEncrypt } from '@/hooks/index';
export {
  type UseCofheEncryptParameters,
  type UseCofheEncryptVariables,
  type UseCofheEncryptReturnType,
} from '@/hooks/useCofheEncrypt';
export {
  useCofheDecrypt,
  type UseCofheDecryptParameters,
  type UseCofheDecryptQueryOptions,
  type UseCofheDecryptReturnType,
} from '@/hooks/useCofheDecrypt';
// The `meta` field of `UseCofheDecryptParameters`
export { type CofheDecryptMeta } from './meta';

// Read contracts
export {
  useCofheReadContract,
  type UseCofheReadContractParameters,
  type UseCofheReadContractQueryOptions,
  type UseCofheReadContractReturnType,
} from '@/hooks/useCofheReadContract';
export {
  useCofheReadContracts,
  type CofheReadContractsResponse,
  type CofheReadContractsItem,
  type UseCofheReadContractsParameters,
  type UseCofheReadContractsQueryOptions,
  type UseCofheReadContractsReturnType,
} from '@/hooks/useCofheReadContracts';

// Write contracts. The `invalidates` option refetches the named reads once the write is mined.
export { useCofheSimulateWriteContract, useCofheWriteContract } from '@/hooks/index';
export {
  type UseCofheSimulateWriteContractParameters,
  type UseCofheSimulateWriteContractQueryOptions,
  type UseCofheSimulateWriteContractReturnType,
} from '@/hooks/useCofheSimulateWriteContract';
export {
  type CofheWriteInvalidates,
  type CofheWriteInvalidationTarget,
  type CofheReadInvalidationDescriptor,
  type UseCofheWriteContractParameters,
  type UseCofheWriteContractVariables,
  type UseCofheWriteContractReturnType,
} from '@/hooks/useCofheWriteContract';
export { type InvalidationContextQueryFilters } from './utils/invalidationContext';

// ACPs
export { useCofheACPs, useCofheActiveACP, useCofheRemoveACP, useCofheSelectACP } from '@/hooks/index';
export {
  type UseCofheACPsParameters,
  type UseCofheACPsReturnType,
  type UseCofheActiveACPReturnType,
  type UseCofheRemoveACPParameters,
  type UseCofheRemoveACPReturnType,
  type UseCofheSelectACPParameters,
  type UseCofheSelectACPReturnType,
} from '@/hooks/useCofheACPs';
export {
  useCofheCreateACP,
  type UseCofheCreateACPParameters,
  type UseCofheCreateACPVariables,
  type UseCofheCreateACPReturnType,
} from '@/hooks/acps/useCofheCreateACP';
export {
  CofheACPScope,
  useCofheACPStatus,
  type CofheACPInput,
  type CofheACPStatus,
  type UseCofheACPStatusReturnType,
} from '@/hooks/useCofheACPScope';

// Sharing ACPs
export {
  useCofheShareOnChain,
  useCofheRevokeACP,
  useCofheIncomingShares,
  useCofheImportShared,
  useCofheRemoveShare,
  type UseCofheShareOnChainParameters,
  type UseCofheShareOnChainVariables,
  type UseCofheShareOnChainReturnType,
  type UseCofheRevokeACPParameters,
  type UseCofheRevokeACPReturnType,
  type UseCofheIncomingSharesParameters,
  type UseCofheIncomingSharesReturnType,
  type UseCofheImportSharedParameters,
  type UseCofheImportSharedVariables,
  type UseCofheImportSharedReturnType,
  type UseCofheRemoveShareParameters,
  type UseCofheRemoveShareReturnType,
} from '@/hooks/acps/useOnChainSharing';
export {
  useCofheShareLabels,
  type CofheShareLabel,
  type UseCofheShareLabelsParameters,
  type UseCofheShareLabelsOptions,
  type UseCofheShareLabelsReturnType,
} from '@/hooks/acps/useCofheShareLabels';

// Thin wrappers over `@cofhe/sdk`: `isCofheEnabled` and `getTaskManagerAddress`
export { useCofheEnabled, useCofheTaskManagerAddress } from '@/hooks/index';
export { type UseCofheEnabledReturnType } from '@/hooks/useCofheEnabled';
export { type UseCofheTaskManagerAddressReturnType } from '@/hooks/useCofheTaskManagerAddress';

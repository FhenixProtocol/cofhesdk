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

// Sharing ACPs
export {
  useCofheShareOnChain,
  useCofheRevokeACP,
  useCofheIncomingShares,
  useCofheImportShared,
  useCofheRemoveShare,
} from '@/hooks/acps/useOnChainSharing';
export { useCofheShareLabels } from '@/hooks/acps/useCofheShareLabels';

// Thin wrappers over `@cofhe/sdk`: `isCofheEnabled` and `getTaskManagerAddress`
export { useCofheEnabled, useCofheTaskManagerAddress } from '@/hooks/index';

// Client
// `createCofheClientBase` and `createCofheConfigBase` are not exported: `node` and `web` import them
// from their source files and export `createCofheClient` and `createCofheConfig`.
export { InitialConnectStore as CONNECT_STORE_DEFAULTS } from './client.js';

// Debug interceptors (neutral, opt-in network hooks for fault injection / logging)
export { setCofheDebugInterceptors, getCofheDebugInterceptors, cofheFetch } from './debug.js';
export type {
  CofheDebugInterceptors,
  CofheOnRequest,
  CofheOnResponse,
  CofheRequestContext,
  CofheRequestOverride,
} from './debug.js';

// Configuration (base implementations)
export { assertNoRenamedConfigKeys } from './config.js';
export type { CofheConfig, CofheInputConfig } from './config.js';
export type { MocksRequestFn } from './mockClients.js';

// Types
export type {
  // Client types
  CofheClient as CofheClient,
  CofheClientConnectionState as CofheClientConnectionState,
  CofheClientACPs as CofheClientACPs,
} from './clientTypes.js';

export type {
  IStorage,
  // Primitive types
  Primitive,
  LiteralToPrimitive,
  // Encryptable types
  EncryptableItem,
  EncryptableBool,
  EncryptableUint8,
  EncryptableUint16,
  EncryptableUint32,
  EncryptableUint64,
  EncryptableUint128,
  EncryptableAddress,
  FheTypeValue,
  // Batch-verified external hash + signature types
  ExternalBoolHash,
  ExternalUint8Hash,
  ExternalUint16Hash,
  ExternalUint32Hash,
  ExternalUint64Hash,
  ExternalUint128Hash,
  ExternalAddressHash,
  ExternalHashProof,
  AnyExternalHash,
  EncryptableToExternalHashMap,
  ExternalItemHashes,
  HashPlusProofResult,
  // Decryption types
  UnsealedItem,
  DecryptPollCallbackFunction,
  DecryptPollCallbackContext,
  DecryptEndpoint,
  // Util types
  EncryptStepCallbackFunction as EncryptSetStateFn,
  EncryptStepCallbackContext,
  TfheThreadsSetting,
} from './types.js';
export { FheTypes, Encryptable, isEncryptableItem, EncryptStep, isLastEncryptionStep } from './types.js';

// Error handling
export { CofheError, CofheErrorCode, isCofheError } from './error.js';

// Key storage
import { createKeysStore as createKeysStoreImpl } from './keyStore.js';
import type { KeysStorage as KeysStorageImpl, KeysStore as KeysStoreImpl } from './keyStore.js';

/**
 * @deprecated Plumbing of the SDK's own key handling, not meant for apps: the client fetches, stores
 * and reuses the FHE keys by itself. Will be removed in a future release.
 */
export const createKeysStore = createKeysStoreImpl;
/** @deprecated The state of `createKeysStore`, which is deprecated. Will be removed with it. */
export type KeysStore = KeysStoreImpl;
/** @deprecated The return type of `createKeysStore`, which is deprecated. Will be removed with it. */
export type KeysStorage = KeysStorageImpl;

// Builders (exported via client, but can be imported directly for typing)
export { EncryptInputsBuilder } from './encrypt/encryptInputsBuilder.js';
export type { EncryptInputsBuilderUnset } from './encrypt/encryptInputsBuilder.js';
export { DecryptForViewBuilder } from './decrypt/decryptForViewBuilder.js';
export { DecryptForTxBuilder } from './decrypt/decryptForTxBuilder.js';
export type { DecryptForTxResult } from './decrypt/decryptForTxBuilder.js';

// Consts (contract addresses, serialized size limits)
export {
  COFHE_ADDRESS_BOOK_ADDRESS,
  TASK_MANAGER_ID,
  MOCKS_TASK_MANAGER_ADDRESS,
  MOCKS_ZK_VERIFIER_ADDRESS,
  MOCKS_ZK_VERIFIER_SIGNER_ADDRESS,
  MOCKS_ZK_VERIFIER_SIGNER_PRIVATE_KEY,
  MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY,
  MOCKS_THRESHOLD_NETWORK_ADDRESS,
} from './consts.js';
import { TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT as TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT_IMPL } from './consts.js';
/**
 * @deprecated A limit the SDK passes to TFHE when it reads keys, not meant for apps. Will be removed in
 * a future release.
 */
export const TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT = TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT_IMPL;

// Task Manager resolution (CoFHEAddressBook)
export { getTaskManagerAddress, isCofheEnabled } from './taskManager.js';

// Decrypt result verification
export { verifyDecryptResult } from './decrypt/verifyDecryptResult.js';

// Utils
import { fheTypeToString as fheTypeToStringImpl } from './utils.js';
/**
 * @deprecated Used by the SDK to send FHE types to its proving worker, not meant for apps. Will be
 * removed in a future release.
 */
export const fheTypeToString = fheTypeToStringImpl;

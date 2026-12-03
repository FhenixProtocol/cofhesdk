import { CofheError, CofheErrorCode } from './error.js';

export type TfheInitializer = () => Promise<boolean>;

/**
 * How many threads tfhe's rayon pool may use for ZK proof generation (web only).
 * - `'auto'` (default): derive from `navigator.hardwareConcurrency`, capped
 * - a positive number: request exactly that many
 * - `false`: stay single-threaded
 */
export type TfheThreadsSetting = number | 'auto' | false;

export interface IStorage {
  getItem: (name: string) => Promise<any>;
  setItem: (name: string, value: any) => Promise<void>;
  removeItem: (name: string) => Promise<void>;
}

export type Primitive = null | undefined | string | number | boolean | symbol | bigint;
export type LiteralToPrimitive<T> = T extends number
  ? number
  : T extends bigint
    ? bigint
    : T extends string
      ? string
      : T extends boolean
        ? boolean
        : T extends symbol
          ? symbol
          : T extends null
            ? null
            : T extends undefined
              ? undefined
              : never;

// FHE TYPES

export const FheTypeValues = ['bool', 'uint8', 'uint16', 'uint32', 'uint64', 'uint128', 'address'] as const;
export type FheTypeValue = (typeof FheTypeValues)[number];

export enum FheTypes {
  Bool = 0,
  Uint4 = 1,
  Uint8 = 2,
  Uint16 = 3,
  Uint32 = 4,
  Uint64 = 5,
  Uint128 = 6,
  Uint160 = 7,
  Uint256 = 8,
  Uint512 = 9,
  Uint1024 = 10,
  Uint2048 = 11,
  Uint2 = 12,
  Uint6 = 13,
  Uint10 = 14,
  Uint12 = 15,
  Uint14 = 16,
  Int2 = 17,
  Int4 = 18,
  Int6 = 19,
  Int8 = 20,
  Int10 = 21,
  Int12 = 22,
  Int14 = 23,
  Int16 = 24,
  Int32 = 25,
  Int64 = 26,
  Int128 = 27,
  Int160 = 28,
  Int256 = 29,
}

export const FheTypeValueUtype = {
  bool: FheTypes.Bool,
  uint8: FheTypes.Uint8,
  uint16: FheTypes.Uint16,
  uint32: FheTypes.Uint32,
  uint64: FheTypes.Uint64,
  uint128: FheTypes.Uint128,
  address: FheTypes.Uint160,
} as const satisfies Record<FheTypeValue, FheTypes>;
export type FheTypeValueUtypeMap<T extends FheTypeValue> = T extends keyof typeof FheTypeValueUtype
  ? (typeof FheTypeValueUtype)[T]
  : never;

/**
 * List of All FHE uint types (excludes bool and address)
 */
export const FheUintUTypes = [
  FheTypes.Uint8,
  FheTypes.Uint16,
  FheTypes.Uint32,
  FheTypes.Uint64,
  FheTypes.Uint128,
  // [U256-DISABLED]
  // FheTypes.Uint256,
] as const;
export type FheUintUTypesType = (typeof FheUintUTypes)[number];

/**
 * List of All FHE types (uints, bool, and address)
 */
export const FheAllUTypes = [
  FheTypes.Bool,
  FheTypes.Uint8,
  FheTypes.Uint16,
  FheTypes.Uint32,
  FheTypes.Uint64,
  FheTypes.Uint128,
  // [U256-DISABLED]
  // FheTypes.Uint256,
  FheTypes.Uint160,
] as const;
type FheAllUTypesType = (typeof FheAllUTypes)[number];

// ENCRYPT

export type EncryptedNumber = {
  data: Uint8Array;
  securityZone: number;
};

export type EncryptableBase<U extends FheTypes, D> = {
  data: D;
  securityZone: number;
  utype: U;
};

export type EncryptableBool = EncryptableBase<FheTypes.Bool, boolean>;
export type EncryptableUint8 = EncryptableBase<FheTypes.Uint8, string | bigint>;
export type EncryptableUint16 = EncryptableBase<FheTypes.Uint16, string | bigint>;
export type EncryptableUint32 = EncryptableBase<FheTypes.Uint32, string | bigint>;
export type EncryptableUint64 = EncryptableBase<FheTypes.Uint64, string | bigint>;
export type EncryptableUint128 = EncryptableBase<FheTypes.Uint128, string | bigint>;
// [U256-DISABLED]
// export type EncryptableUint256 = EncryptableBase<FheTypes.Uint256, string | bigint>;
export type EncryptableAddress = EncryptableBase<FheTypes.Uint160, string | bigint>;

/**
 * Maps FheTypeValue to its corresponding Encryptable type
 * If a new FheTypeValue is added, this type must be updated to include it
 */
type EncryptableTypeMap = {
  bool: EncryptableBool;
  address: EncryptableAddress;
  uint8: EncryptableUint8;
  uint16: EncryptableUint16;
  uint32: EncryptableUint32;
  uint64: EncryptableUint64;
  uint128: EncryptableUint128;
  // [U256-DISABLED]
  // uint256: EncryptableUint256;
};

/**
 * Ensures all FheTypeValue keys are present as factory functions.
 * TypeScript will error if EncryptableTypeMap is missing any FheTypeValue key.
 */
type EncryptableFactories = {
  [K in FheTypeValue]: (data: EncryptableTypeMap[K]['data'], securityZone?: number) => EncryptableTypeMap[K];
};

type EncryptableFactory = EncryptableFactories & {
  create: {
    (type: 'bool', data: EncryptableBool['data'], securityZone?: number): EncryptableBool;
    (type: 'address', data: EncryptableAddress['data'], securityZone?: number): EncryptableAddress;
    (type: 'uint8', data: EncryptableUint8['data'], securityZone?: number): EncryptableUint8;
    (type: 'uint16', data: EncryptableUint16['data'], securityZone?: number): EncryptableUint16;
    (type: 'uint32', data: EncryptableUint32['data'], securityZone?: number): EncryptableUint32;
    (type: 'uint64', data: EncryptableUint64['data'], securityZone?: number): EncryptableUint64;
    (type: 'uint128', data: EncryptableUint128['data'], securityZone?: number): EncryptableUint128;
    // [U256-DISABLED]
    // (type: 'uint256', data: EncryptableUint256['data'], securityZone?: number): EncryptableUint256;

    (type: FheTypeValue, data: EncryptableItem['data'], securityZone?: number): EncryptableItem;
  };
};

const EncryptableFactoriesImpl = {
  bool: (data: EncryptableBool['data'], securityZone = 0) => ({ data, securityZone, utype: FheTypes.Bool }),
  address: (data: EncryptableAddress['data'], securityZone = 0) => ({ data, securityZone, utype: FheTypes.Uint160 }),
  uint8: (data: EncryptableUint8['data'], securityZone = 0) => ({ data, securityZone, utype: FheTypes.Uint8 }),
  uint16: (data: EncryptableUint16['data'], securityZone = 0) => ({ data, securityZone, utype: FheTypes.Uint16 }),
  uint32: (data: EncryptableUint32['data'], securityZone = 0) => ({ data, securityZone, utype: FheTypes.Uint32 }),
  uint64: (data: EncryptableUint64['data'], securityZone = 0) => ({ data, securityZone, utype: FheTypes.Uint64 }),
  uint128: (data: EncryptableUint128['data'], securityZone = 0) => ({ data, securityZone, utype: FheTypes.Uint128 }),
  // [U256-DISABLED]
  // uint256: (data: EncryptableUint256['data'], securityZone = 0) =>
  //   ({ data, securityZone, utype: FheTypes.Uint256 }) as EncryptableUint256,
} satisfies EncryptableFactories;

/* eslint-disable no-redeclare */
function createEncryptableByLiteral(
  type: 'bool',
  data: EncryptableBool['data'],
  securityZone?: number
): EncryptableBool;
function createEncryptableByLiteral(
  type: 'address',
  data: EncryptableAddress['data'],
  securityZone?: number
): EncryptableAddress;
function createEncryptableByLiteral(
  type: 'uint8',
  data: EncryptableUint8['data'],
  securityZone?: number
): EncryptableUint8;
function createEncryptableByLiteral(
  type: 'uint16',
  data: EncryptableUint16['data'],
  securityZone?: number
): EncryptableUint16;
function createEncryptableByLiteral(
  type: 'uint32',
  data: EncryptableUint32['data'],
  securityZone?: number
): EncryptableUint32;
function createEncryptableByLiteral(
  type: 'uint64',
  data: EncryptableUint64['data'],
  securityZone?: number
): EncryptableUint64;
function createEncryptableByLiteral(
  type: 'uint128',
  data: EncryptableUint128['data'],
  securityZone?: number
): EncryptableUint128;
function createEncryptableByLiteral(
  type: FheTypeValue,
  data: EncryptableItem['data'],
  securityZone?: number
): EncryptableItem;
function createEncryptableByLiteral(
  type: FheTypeValue,
  data: EncryptableItem['data'],
  securityZone = 0
): EncryptableItem {
  switch (type) {
    case 'bool': {
      if (typeof data !== 'boolean') {
        throw new CofheError({
          code: CofheErrorCode.InvalidArgument,
          message: 'Bool encryptable data must be boolean',
          hint: "Pass true or false: Encryptable.create('bool', true).",
          context: { type, received: typeof data },
        });
      }
      return EncryptableFactoriesImpl.bool(data, securityZone);
    }
    case 'address':
    case 'uint8':
    case 'uint16':
    case 'uint32':
    case 'uint64':
    case 'uint128': {
      if (typeof data === 'boolean') {
        throw new CofheError({
          code: CofheErrorCode.InvalidArgument,
          message: 'Uint encryptable data must be string or bigint',
          hint: `Pass a bigint or an integer string: Encryptable.create('${type}', 42n). For a boolean use Encryptable.create('bool', value).`,
          context: { type, received: typeof data },
        });
      }
      return EncryptableFactoriesImpl[type](data, securityZone);
    }
    default: {
      // Exhaustiveness guard
      const _exhaustive: never = type;
      throw new CofheError({
        code: CofheErrorCode.InvalidArgument,
        message: `Unsupported encryptable type: ${_exhaustive}`,
        hint: `Supported types: ${FheTypeValues.join(', ')}.`,
        context: { type: _exhaustive },
      });
    }
  }
}
/* eslint-enable no-redeclare */

export const Encryptable = {
  ...EncryptableFactoriesImpl,
  create: createEncryptableByLiteral,
} satisfies EncryptableFactory;

export type EncryptableItem =
  | EncryptableBool
  | EncryptableUint8
  | EncryptableUint16
  | EncryptableUint32
  | EncryptableUint64
  | EncryptableUint128
  // [U256-DISABLED]
  // | EncryptableUint256
  | EncryptableAddress;

export type EncryptableItemByFheType<T extends FheTypes> = T extends FheTypes.Bool
  ? EncryptableBool
  : T extends FheTypes.Uint8
    ? EncryptableUint8
    : T extends FheTypes.Uint16
      ? EncryptableUint16
      : T extends FheTypes.Uint32
        ? EncryptableUint32
        : T extends FheTypes.Uint64
          ? EncryptableUint64
          : T extends FheTypes.Uint128
            ? EncryptableUint128
            : // [U256-DISABLED]
              // : T extends FheTypes.Uint256
              //   ? EncryptableUint256
              T extends FheTypes.Uint160
              ? EncryptableAddress
              : never;

export function isEncryptableItem(value: unknown): value is EncryptableItem {
  return (
    // Is object and exists
    typeof value === 'object' &&
    value !== null &&
    // Has securityZone
    'securityZone' in value &&
    typeof value.securityZone === 'number' &&
    // Has utype
    'utype' in value &&
    FheAllUTypes.includes(value.utype as FheAllUTypesType) &&
    // Has data
    'data' in value &&
    ['string', 'number', 'bigint', 'boolean'].includes(typeof value.data)
  );
}

export enum EncryptStep {
  InitTfhe = 'initTfhe',
  FetchKeys = 'fetchKeys',
  Pack = 'pack',
  Prove = 'prove',
  Verify = 'verify',
}

export function isLastEncryptionStep(step: EncryptStep): boolean {
  return step === EncryptStep.Verify;
}

/**
 * What a step event carries. Every event has `isStart`, `isEnd` and `duration`; the other fields
 * are present on the events named in their description.
 *
 * `InitTfhe`, `FetchKeys`, `Pack` and `Prove` run on one proving path: the worker, or the calling
 * thread. When the worker path fails, the calling thread runs all four again from `InitTfhe`, and
 * those events are reported too. `Verify` runs on neither path.
 */
export type EncryptStepCallbackContext = Record<string, any> & {
  /** This event is the start of the step. */
  isStart: boolean;
  /** This event is the end of the step. A step that fails has no end event. */
  isEnd: boolean;
  /** On an end event: how long the step took, in ms. 0 on a start event. */
  duration: number;

  /**
   * Every event of the four proving steps: the step runs in the worker (true) or on the calling
   * thread (false).
   */
  inWorker?: boolean;
  /**
   * Every event of the calling-thread run that follows a failed worker run: why the worker
   * failed. Absent on every other event, so its presence marks the fallback.
   */
  workerFailedError?: string;

  /** `InitTfhe` end: TFHE was started by this step (false: it already was). */
  tfheInitializationExecuted?: boolean;
  /** `FetchKeys` end: the FHE public key was downloaded by this step (false: it was stored). */
  fheKeyFetchedFromCoFHE?: boolean;
  /** `FetchKeys` end: the CRS was downloaded by this step (false: it was stored). */
  crsFetchedFromCoFHE?: boolean;
  /** `Prove` end: a worker was asked for (`useWorkers` in the config, or `setUseWorker`). What happened is `inWorker`. */
  useWorker?: boolean;

  /** `Pack` end. @deprecated Same as `inWorker`. */
  packedInWorker?: boolean;
  /** `Prove` end. @deprecated Same as `inWorker`. */
  usedWorker?: boolean;

  /** End events of an encrypt against the mocks: nothing real ran in this step. */
  isMocks?: boolean;
  /** End events of an encrypt against the mocks: the pause that stood in for the step, in ms. */
  mockSleep?: number;
};
export type EncryptStepCallbackFunction = (state: EncryptStep, context?: EncryptStepCallbackContext) => void;

// HASH PLUS PROOF ENCRYPTED INPUTS

/**
 * Branded bytes32 types for external encrypted inputs (Solidity: externalEbool, externalEuint*, externalEaddress).
 * The readonly `utype` field brands each hash so it can't be accidentally passed to the wrong asE* function.
 */
export type ExternalBoolHash = `0x${string}` & { readonly utype: FheTypes.Bool };
export type ExternalUint8Hash = `0x${string}` & { readonly utype: FheTypes.Uint8 };
export type ExternalUint16Hash = `0x${string}` & { readonly utype: FheTypes.Uint16 };
export type ExternalUint32Hash = `0x${string}` & { readonly utype: FheTypes.Uint32 };
export type ExternalUint64Hash = `0x${string}` & { readonly utype: FheTypes.Uint64 };
export type ExternalUint128Hash = `0x${string}` & { readonly utype: FheTypes.Uint128 };
export type ExternalAddressHash = `0x${string}` & { readonly utype: FheTypes.Uint160 };

/**
 * Branded batch signature (Solidity: bytes memory signature).
 * A single ECDSA signature (65-byte r||s||v, hex-encoded) authenticating an entire batch of
 * ciphertexts at once — it covers keccak256(h_0 || h_1 || ... || h_n), where each h_i is the
 * per-ciphertext message hash for the corresponding ExternalItemHashes entry, in order.
 */
export type ExternalHashProof = `0x${string}` & { readonly _kind: 'ExternalHashProof' };

/** Union of all External*Hash types — useful for utilities that operate on any hash without caring about the specific FHE type. */
export type AnyExternalHash =
  | ExternalBoolHash
  | ExternalUint8Hash
  | ExternalUint16Hash
  | ExternalUint32Hash
  | ExternalUint64Hash
  | ExternalUint128Hash
  | ExternalAddressHash;

/**
 * Maps a single EncryptableItem to its corresponding External*Hash type.
 */
export type EncryptableToExternalHashMap<E extends EncryptableItem> = E extends EncryptableBool
  ? ExternalBoolHash
  : E extends EncryptableUint8
    ? ExternalUint8Hash
    : E extends EncryptableUint16
      ? ExternalUint16Hash
      : E extends EncryptableUint32
        ? ExternalUint32Hash
        : E extends EncryptableUint64
          ? ExternalUint64Hash
          : E extends EncryptableUint128
            ? ExternalUint128Hash
            : E extends EncryptableAddress
              ? ExternalAddressHash
              : never;

/**
 * Maps an EncryptableItem[] tuple to a tuple of corresponding External*Hash types,
 * preserving index positions. e.g. [EncryptableBool, EncryptableUint32] → [ExternalBoolHash, ExternalUint32Hash]
 */
export type ExternalItemHashes<T extends EncryptableItem[]> = {
  [K in keyof T]: T[K] extends EncryptableItem ? EncryptableToExternalHashMap<T[K]> : never;
};

/**
 * Return type of EncryptInputsBuilder.execute().
 * Tuple of per-input hashes in input order, followed by the single batch signature that
 * authenticates all of them together.
 * e.g. [Encryptable.bool(true), Encryptable.uint32(5)] → [ExternalBoolHash, ExternalUint32Hash, ExternalHashProof]
 */
export type HashPlusProofResult<T extends EncryptableItem[]> = [...ExternalItemHashes<T>, ExternalHashProof];

// DECRYPT

export type DecryptEndpoint = 'decrypt' | 'sealoutput';

/**
 * Passed to `.onPoll(...)` before each retry of a decrypt request: while the network answers that
 * the result is not ready yet, or that access is denied inside the window set by
 * `.setAccessDeniedRetryTimeout(...)`.
 */
export type DecryptPollCallbackContext = {
  operation: DecryptEndpoint;
  /** @deprecated Always an empty string. The network answers in the request's own response, so there is no request to follow. */
  requestId: string;
  attemptIndex: number;
  elapsedMs: number;
  /** Wait before the next attempt, in ms. It varies from one retry to the next. */
  intervalMs: number;
  timeoutMs: number;
};

export type DecryptPollCallbackFunction = (context: DecryptPollCallbackContext) => void;

/**
 * Decrypted plaintext value returned by view-decryption helpers.
 *
 * This is a scalar JS value (not a wrapper object):
 * - `boolean` for `FheTypes.Bool`
 * - checksummed address `string` for `FheTypes.Uint160`
 * - `bigint` for supported integer utypes
 */
export type UnsealedItem<U extends FheTypes> = U extends FheTypes.Bool
  ? boolean
  : U extends FheTypes.Uint160
    ? string
    : U extends FheUintUTypesType
      ? bigint
      : never;

import { CofheError, CofheErrorCode } from './error.js';

export type TfheInitializer = () => Promise<boolean>;

/**
 * The type of the `tfheThreads` config option. Use it to type a setting you work out before passing
 * it to `createCofheConfig`.
 *
 * How many threads tfhe's rayon pool may use for ZK proof generation (web only).
 * - `'auto'` (default): derive from `navigator.hardwareConcurrency`, capped
 * - a positive number: request exactly that many
 * - `false`: stay single-threaded
 */
export type TfheThreadsSetting = number | 'auto' | false;

/**
 * The contract for a key storage: three async calls, like an async key-value store. Implement it to
 * keep the FHE keys somewhere of your own, and pass the object as `fheKeyStorage` in
 * `createCofheConfig`.
 */
export interface IStorage {
  getItem: (name: string) => Promise<any>;
  setItem: (name: string, value: any) => Promise<void>;
  removeItem: (name: string) => Promise<void>;
}

/**
 * A JavaScript primitive. Exported for the type helpers of `@cofhe/abi`.
 *
 * @internal Used internally; not a supported API. Undocumented and may change in any release.
 */
export type Primitive = null | undefined | string | number | boolean | symbol | bigint;
/**
 * Widens a literal type to its primitive: `5` to `number`, `'a'` to `string`. Exported for the type
 * helpers of `@cofhe/abi`.
 *
 * @internal Used internally; not a supported API. Undocumented and may change in any release.
 */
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
/**
 * The FHE types by name: `'bool'`, `'uint8'` to `'uint128'`, and `'address'`. Use these strings where
 * the SDK asks for a type, as in `client.decryptForView(handle, 'uint64')` or
 * `Encryptable.create('uint32', 5n)`.
 */
export type FheTypeValue = (typeof FheTypeValues)[number];

/**
 * The FHE types as the numbers the contracts use: `euint32` is `FheTypes.Uint32`, `eaddress` is
 * `FheTypes.Uint160`. Use it when a type comes from a contract or an ABI; in app code the string
 * names of `FheTypeValue` are usually simpler.
 *
 * The SDK encrypts and decrypts `Bool`, `Uint8` to `Uint128` and `Uint160`.
 */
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

export type EncryptableBase<U extends FheTypes, D> = {
  data: D;
  securityZone: number;
  utype: U;
};

/**
 * A boolean ready to encrypt, as made by `Encryptable.bool(value)`. Use the type for a variable or
 * a parameter that holds one.
 */
export type EncryptableBool = EncryptableBase<FheTypes.Bool, boolean>;
/**
 * A uint8 ready to encrypt, as made by `Encryptable.uint8(value)`. Use the type for a variable or
 * a parameter that holds one.
 */
export type EncryptableUint8 = EncryptableBase<FheTypes.Uint8, string | bigint>;
/**
 * A uint16 ready to encrypt, as made by `Encryptable.uint16(value)`. Use the type for a variable or
 * a parameter that holds one.
 */
export type EncryptableUint16 = EncryptableBase<FheTypes.Uint16, string | bigint>;
/**
 * A uint32 ready to encrypt, as made by `Encryptable.uint32(value)`. Use the type for a variable or
 * a parameter that holds one.
 */
export type EncryptableUint32 = EncryptableBase<FheTypes.Uint32, string | bigint>;
/**
 * A uint64 ready to encrypt, as made by `Encryptable.uint64(value)`. Use the type for a variable or
 * a parameter that holds one.
 */
export type EncryptableUint64 = EncryptableBase<FheTypes.Uint64, string | bigint>;
/**
 * A uint128 ready to encrypt, as made by `Encryptable.uint128(value)`. Use the type for a variable or
 * a parameter that holds one.
 */
export type EncryptableUint128 = EncryptableBase<FheTypes.Uint128, string | bigint>;
// [U256-DISABLED]
// export type EncryptableUint256 = EncryptableBase<FheTypes.Uint256, string | bigint>;
/**
 * An address ready to encrypt, as made by `Encryptable.address(value)`. Use the type for a variable or
 * a parameter that holds one.
 */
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

/**
 * Wraps plain values so that `client.encryptInputs` knows which FHE type to encrypt each one as. Use
 * one factory per input: `Encryptable.uint32(5n)`, `Encryptable.bool(true)`,
 * `Encryptable.address('0x...')`. Use `Encryptable.create('uint32', 5n)` when the type is only known
 * at run time.
 *
 * @example
 * const [amount, flag, signature] = await client
 *   .encryptInputs([Encryptable.uint64(100n), Encryptable.bool(true)])
 *   .setConsumingContract(contractAddress)
 *   .execute();
 */
export const Encryptable = {
  ...EncryptableFactoriesImpl,
  create: createEncryptableByLiteral,
} satisfies EncryptableFactory;

/**
 * Any one value ready to encrypt: the union of the `Encryptable*` types. Use it to type a list of
 * inputs for `client.encryptInputs`.
 */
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

/**
 * Tells whether an unknown value is an `EncryptableItem`. Use it when inputs reach your code untyped,
 * for example from form state, before you pass them to `client.encryptInputs`.
 */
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

/**
 * The stages of one `encryptInputs` run, in order: start TFHE, fetch the keys, pack, prove, verify.
 * Use it in an `.onStep(...)` callback to show progress.
 */
export enum EncryptStep {
  InitTfhe = 'initTfhe',
  FetchKeys = 'fetchKeys',
  Pack = 'pack',
  Prove = 'prove',
  Verify = 'verify',
}

/**
 * Tells whether `step` is the final stage of an encryption (`Verify`). Use it in an `.onStep(...)`
 * callback, together with `context.isEnd`, to know that the encryption is done.
 */
export function isLastEncryptionStep(step: EncryptStep): boolean {
  return step === EncryptStep.Verify;
}

/**
 * The second argument of an `.onStep(...)` callback on the encrypt builder.
 *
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
/**
 * The type of the callback passed to `.onStep(...)` on the encrypt builder; the package exports it
 * as `EncryptSetStateFn`. Use it to type a progress handler that you define outside the call.
 */
export type EncryptStepCallbackFunction = (state: EncryptStep, context?: EncryptStepCallbackContext) => void;

// HASH PLUS PROOF ENCRYPTED INPUTS

/**
 * An encrypted bool as a contract takes it: an `externalEbool` argument. `client.encryptInputs` returns
 * it; pass it to the contract call as it is.
 *
 * The `External*Hash` types are branded bytes32 values. The readonly `utype` field brands each hash so
 * it can't be accidentally passed to the wrong asE* function.
 */
export type ExternalBoolHash = `0x${string}` & { readonly utype: FheTypes.Bool };
/**
 * An encrypted uint8 as a contract takes it: an `externalEuint8` argument. `client.encryptInputs` returns it;
 * pass it to the contract call as it is.
 */
export type ExternalUint8Hash = `0x${string}` & { readonly utype: FheTypes.Uint8 };
/**
 * An encrypted uint16 as a contract takes it: an `externalEuint16` argument. `client.encryptInputs` returns it;
 * pass it to the contract call as it is.
 */
export type ExternalUint16Hash = `0x${string}` & { readonly utype: FheTypes.Uint16 };
/**
 * An encrypted uint32 as a contract takes it: an `externalEuint32` argument. `client.encryptInputs` returns it;
 * pass it to the contract call as it is.
 */
export type ExternalUint32Hash = `0x${string}` & { readonly utype: FheTypes.Uint32 };
/**
 * An encrypted uint64 as a contract takes it: an `externalEuint64` argument. `client.encryptInputs` returns it;
 * pass it to the contract call as it is.
 */
export type ExternalUint64Hash = `0x${string}` & { readonly utype: FheTypes.Uint64 };
/**
 * An encrypted uint128 as a contract takes it: an `externalEuint128` argument. `client.encryptInputs` returns it;
 * pass it to the contract call as it is.
 */
export type ExternalUint128Hash = `0x${string}` & { readonly utype: FheTypes.Uint128 };
/**
 * An encrypted address as a contract takes it: an `externalEaddress` argument. `client.encryptInputs` returns it;
 * pass it to the contract call as it is.
 */
export type ExternalAddressHash = `0x${string}` & { readonly utype: FheTypes.Uint160 };

/**
 * The signature that goes with the hashes of one `encryptInputs` batch: the last element of its
 * result. Pass it to the contract call next to the hashes.
 *
 * Branded batch signature (Solidity: bytes memory signature).
 * A single ECDSA signature (65-byte r||s||v, hex-encoded) authenticating an entire batch of
 * ciphertexts at once — it covers keccak256(h_0 || h_1 || ... || h_n), where each h_i is the
 * per-ciphertext message hash for the corresponding ExternalItemHashes entry, in order.
 */
export type ExternalHashProof = `0x${string}` & { readonly _kind: 'ExternalHashProof' };

/**
 * Union of all `External*Hash` types. Use it to type a helper that takes any encrypted input, whatever
 * its FHE type.
 */
export type AnyExternalHash =
  | ExternalBoolHash
  | ExternalUint8Hash
  | ExternalUint16Hash
  | ExternalUint32Hash
  | ExternalUint64Hash
  | ExternalUint128Hash
  | ExternalAddressHash;

/**
 * Maps a single EncryptableItem to its corresponding External*Hash type. Use it to type a wrapper
 * around `encryptInputs` that returns the hash for one input.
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
 *
 * Use it to type the hashes of a batch without the signature that follows them.
 */
export type ExternalItemHashes<T extends EncryptableItem[]> = {
  [K in keyof T]: T[K] extends EncryptableItem ? EncryptableToExternalHashMap<T[K]> : never;
};

/**
 * Return type of EncryptInputsBuilder.execute().
 * Tuple of per-input hashes in input order, followed by the single batch signature that
 * authenticates all of them together.
 * e.g. [Encryptable.bool(true), Encryptable.uint32(5)] → [ExternalBoolHash, ExternalUint32Hash, ExternalHashProof]
 *
 * Use it to type a variable that holds the result, or the return value of your own wrapper.
 */
export type HashPlusProofResult<T extends EncryptableItem[]> = [...ExternalItemHashes<T>, ExternalHashProof];

// DECRYPT

/**
 * Which decrypt request a poll event belongs to: `'decrypt'` for `decryptForTx`, `'sealoutput'` for
 * `decryptForView`. Read it from `context.operation` in an `.onPoll(...)` callback.
 */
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

/**
 * The type of the callback passed to `.onPoll(...)` on the decrypt builders. Use it to type a handler
 * that you define outside the call, for example one that tells the user the result is still pending.
 */
export type DecryptPollCallbackFunction = (context: DecryptPollCallbackContext) => void;

/**
 * The plain value that `client.decryptForView(...).execute()` resolves to, by FHE type. Use it to type
 * a variable or a wrapper's return value.
 *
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

import { CofheError, CofheErrorCode } from './error.js';
import { FheTypes } from './types.js';

// Layout of the low two bytes of a handle, as the Task Manager writes them:
// `... | isTrivial (1 bit) | utype (7 bits) | securityZone (int8)`.
const UTYPE_MASK = 0x7fn;
const TRIVIAL_BIT = 0x80n;
const UTYPE_BYTE_OFFSET = 8n;
const MAX_HANDLE = (1n << 256n) - 1n;

/** The shape of the plaintext a handle decrypts to: what `decryptForView` returns for it. */
export type HandleValueKind = 'bool' | 'address' | 'uint';

/**
 * A handle (ctHash) parsed once, in every form the SDK sends it in, with the fields the Task
 * Manager encodes into it.
 */
export type Handle = {
  /** As a contract argument. */
  value: bigint;
  /** 32 bytes, 0x-prefixed: what `encryptInputs` returns. */
  hex: `0x${string}`;
  /** 64 hex digits, no prefix: what the threshold network takes as `ct_tempkey`. */
  wire: string;
  /** The FHE type id in the handle. A member of `FheTypes` for every handle the protocol issues. */
  utype: number;
  securityZone: number;
  /** The handle is a trivial encryption (`FHE.asEuint*(plaintext)`). */
  isTrivial: boolean;
};

/**
 * Parses a handle given as a bigint, or as a decimal or 0x-prefixed string.
 * @throws {CofheError} `INVALID_ARGUMENT` for a value that is not a 256-bit unsigned integer.
 */
export function parseHandle(ctHash: bigint | string): Handle {
  let value: bigint;
  try {
    value = BigInt(ctHash);
  } catch {
    throw new CofheError({
      code: CofheErrorCode.InvalidArgument,
      message: 'Handle is not a number',
      hint: 'Pass the handle as read from the contract: a bigint, or a decimal or 0x-prefixed string.',
      context: { received: typeof ctHash },
    });
  }

  if (value < 0n || value > MAX_HANDLE) {
    throw new CofheError({
      code: CofheErrorCode.InvalidArgument,
      message: 'Handle is out of range',
      hint: 'A handle is a 256-bit unsigned integer (bytes32).',
    });
  }

  const wire = value.toString(16).padStart(64, '0');
  const typeByte = value >> UTYPE_BYTE_OFFSET;

  return {
    value,
    hex: `0x${wire}`,
    wire,
    utype: Number(typeByte & UTYPE_MASK),
    securityZone: Number(BigInt.asIntN(8, value)),
    isTrivial: (typeByte & TRIVIAL_BIT) !== 0n,
  };
}

/** The shape of the plaintext of an FHE type, or `undefined` for a type the SDK does not decrypt. */
export function valueKindOf(utype: number): HandleValueKind | undefined {
  switch (utype) {
    case FheTypes.Bool:
      return 'bool';
    case FheTypes.Uint160:
      return 'address';
    case FheTypes.Uint8:
    case FheTypes.Uint16:
    case FheTypes.Uint32:
    case FheTypes.Uint64:
    case FheTypes.Uint128:
      return 'uint';
    default:
      return undefined;
  }
}

/**
 * Checks that `handle` points at a ciphertext.
 *
 * An encrypted Solidity variable reads as `0` until it is first assigned. Such a handle has no
 * type either: its type byte is 0, which would read as `Bool`.
 *
 * @throws {CofheError} `INVALID_ARGUMENT` for a handle of `0`.
 */
export function assertHandleIsSet(handle: Handle): void {
  if (handle.value !== 0n) return;

  throw new CofheError({
    code: CofheErrorCode.InvalidArgument,
    message: 'Handle is zero: the encrypted value was never set',
    hint: 'An encrypted variable reads as 0 until the contract first assigns it. Decrypt only once the handle is not 0.',
  });
}

/**
 * Checks that decrypting `handle` as `utype` gives a value of the right shape.
 *
 * The plaintext comes back as one integer, and `utype` only decides how it is presented: a
 * `uint64` handle read as `'bool'` used to come back as `true` for any balance above zero. A
 * different uint width gives the same bigint, so it is not an error.
 *
 * @throws {CofheError} `INVALID_UTYPE` when the handle holds a value of another shape.
 */
export function assertUtypeMatchesHandle(handle: Handle, utype: FheTypes): void {
  const requested = valueKindOf(utype);
  const actual = valueKindOf(handle.utype);
  if (requested === actual) return;

  throw new CofheError({
    code: CofheErrorCode.InvalidUtype,
    message: `Handle holds ${describe(handle.utype)}, but it was decrypted as ${describe(utype)}`,
    hint: 'Pass the FHE type of the Solidity variable the handle was read from (ebool: "bool", eaddress: "address", euint64: "uint64").',
    context: { handleUtype: handle.utype, requestedUtype: utype },
  });
}

const describe = (utype: number): string => {
  const name = FheTypes[utype];
  return name == null ? `an unknown type (${utype})` : `${name} (${utype})`;
};

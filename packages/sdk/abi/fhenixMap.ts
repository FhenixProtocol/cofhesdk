import type {
  ExternalAddressHash,
  ExternalBoolHash,
  ExternalUint128Hash,
  ExternalUint16Hash,
  ExternalUint32Hash,
  ExternalUint64Hash,
  ExternalUint8Hash,
  FheTypes,
} from '../core/types.js';
import type {
  AbiParameter,
  AbiParameterKind,
  AbiTypeToPrimitiveType,
  SolidityTuple,
  ResolvedRegister,
  SolidityFixedArraySizeLookup,
} from 'abitype';
import type { AbiBasicType, Error, Merge, Tuple, MaybeExtractArrayParameterType } from './utils';

/**
 * An encrypted bool as a contract read returns it: the handle (`ctHash`) with its FHE type. An
 * `ebool` output becomes this after `transformEncryptedReturnTypes`. Pass `ctHash` to
 * `client.decryptForView` to read the value.
 */
export type EBool = {
  ctHash: string;
  utype: FheTypes.Bool;
};
/**
 * An encrypted uint8 as a contract read returns it: the handle (`ctHash`) with its FHE type. An
 * `euint8` output becomes this after `transformEncryptedReturnTypes`. Pass `ctHash` to
 * `client.decryptForView` to read the value.
 */
export type EUint8 = {
  ctHash: string;
  utype: FheTypes.Uint8;
};
/**
 * An encrypted uint16 as a contract read returns it: the handle (`ctHash`) with its FHE type. An
 * `euint16` output becomes this after `transformEncryptedReturnTypes`. Pass `ctHash` to
 * `client.decryptForView` to read the value.
 */
export type EUint16 = {
  ctHash: string;
  utype: FheTypes.Uint16;
};
/**
 * An encrypted uint32 as a contract read returns it: the handle (`ctHash`) with its FHE type. An
 * `euint32` output becomes this after `transformEncryptedReturnTypes`. Pass `ctHash` to
 * `client.decryptForView` to read the value.
 */
export type EUint32 = {
  ctHash: string;
  utype: FheTypes.Uint32;
};
/**
 * An encrypted uint64 as a contract read returns it: the handle (`ctHash`) with its FHE type. An
 * `euint64` output becomes this after `transformEncryptedReturnTypes`. Pass `ctHash` to
 * `client.decryptForView` to read the value.
 */
export type EUint64 = {
  ctHash: string;
  utype: FheTypes.Uint64;
};
/**
 * An encrypted uint128 as a contract read returns it: the handle (`ctHash`) with its FHE type. An
 * `euint128` output becomes this after `transformEncryptedReturnTypes`. Pass `ctHash` to
 * `client.decryptForView` to read the value.
 */
export type EUint128 = {
  ctHash: string;
  utype: FheTypes.Uint128;
};
/**
 * An encrypted address as a contract read returns it: the handle (`ctHash`) with its FHE type. An
 * `eaddress` output becomes this after `transformEncryptedReturnTypes`. Pass `ctHash` to
 * `client.decryptForView` to read the value.
 */
export type EAddress = {
  ctHash: string;
  utype: FheTypes.Uint160;
};
/**
 * Any encrypted value that a contract read returns: the union of `EBool`, `EUint8` to `EUint128` and
 * `EAddress`. Use it to type a helper that takes an encrypted read result whatever its FHE type.
 */
export type EncryptedReturnType = EBool | EUint8 | EUint16 | EUint32 | EUint64 | EUint128 | EAddress;

/**
 * Narrows {@link EncryptedReturnType} to the specific member matching a given `utype`.
 *
 * @example
 * type T = EncryptedReturnTypeByUtype<FheTypes.Uint32> // EUint32
 */
export type EncryptedReturnTypeByUtype<U extends FheTypes> = Extract<EncryptedReturnType, { utype: U }>;

/**
 * Maps the `internalType` names of the encrypted Solidity types to their TypeScript types:
 * `externalEuint32` to `ExternalUint32Hash`, `euint32` to `EUint32`, and so on. The ABI types of this
 * entry are built on it. Use it when you write your own type over a contract ABI.
 */
export type FhenixInternalTypeMap = {
  // Encrypted input handles (Solidity: externalEbool, externalEuint*, externalEaddress -
  // plain bytes32-based value types, not structs)
  externalEbool: ExternalBoolHash;
  externalEuint8: ExternalUint8Hash;
  externalEuint16: ExternalUint16Hash;
  externalEuint32: ExternalUint32Hash;
  externalEuint64: ExternalUint64Hash;
  externalEuint128: ExternalUint128Hash;
  externalEaddress: ExternalAddressHash;

  // Exposed encrypted primitives
  ebool: EBool;
  euint8: EUint8;
  euint16: EUint16;
  euint32: EUint32;
  euint64: EUint64;
  euint128: EUint128;
  eaddress: EAddress;
};

/**
 * The names of the encrypted Solidity types as they appear in an ABI's `internalType`:
 * `'externalEbool'` to `'externalEaddress'` for inputs, `'ebool'` to `'eaddress'` for outputs. Use it to
 * test whether an ABI parameter is encrypted.
 */
export type FhenixInternalTypeMapUnion = keyof FhenixInternalTypeMap;

/**
 * The TypeScript type of one ABI parameter of a CoFHE contract. Like abitype's
 * `AbiParameterToPrimitiveType`, but aware of encrypted types: an `externalEuint32` is an
 * `ExternalUint32Hash` and an `euint32` is an `EUint32`, also inside arrays and structs. Use it to type
 * a single parameter when you build your own types over an ABI.
 */
export type CofheAbiParameterToPrimitiveType<
  abiParameter extends AbiParameter | { name: string; type: unknown; internalType?: unknown },
  abiParameterKind extends AbiParameterKind = AbiParameterKind,
  // 1. Check to see if type is basic (not tuple or array) and can be looked up immediately.
> = abiParameter['internalType'] extends FhenixInternalTypeMapUnion
  ? FhenixInternalTypeMap[abiParameter['internalType']]
  : abiParameter['type'] extends AbiBasicType
    ? AbiTypeToPrimitiveType<abiParameter['type'], abiParameterKind>
    : // 2. Check if type is tuple and covert each component
      abiParameter extends {
          type: SolidityTuple;
          components: infer components extends readonly AbiParameter[];
        }
      ? CofheAbiComponentsToPrimitiveType<components, abiParameterKind>
      : // 2.5 Check if type is array of fhenix types (struct InEuint32[2])
        MaybeExtractArrayParameterType<abiParameter['internalType']> extends [
            infer head extends FhenixInternalTypeMapUnion,
            infer size,
          ]
        ? CofheArrayToPrimitiveType<head, size>
        : // 3. Check if type is array.
          MaybeExtractArrayParameterType<abiParameter['type']> extends [infer head extends string, infer size]
          ? CofheAbiArrayToPrimitiveType<abiParameter, abiParameterKind, head, size>
          : // 4. If type is not basic, tuple, or array, we don't know what the type is.
            // This can happen when a fixed-length array is out of range (`Size` doesn't exist in `SolidityFixedArraySizeLookup`),
            // the array has depth greater than `ResolvedRegister['arrayMaxDepth']`, etc.
            ResolvedRegister['strictAbiType'] extends true
            ? Error<`Unknown type '${abiParameter['type'] & string}'.`>
            : // 5. If we've gotten this far, let's check for errors in tuple components.
              // (Happens for recursive tuple typed data types.)
              abiParameter extends { components: Error<string> }
              ? abiParameter['components']
              : unknown;

/**
 * The TypeScript types of a list of ABI parameters of a CoFHE contract, such as the `inputs` or the
 * `outputs` of a function. See `CofheAbiParameterToPrimitiveType` for how each one is mapped.
 */
export type CofheAbiParametersToPrimitiveTypes<
  abiParameters extends readonly AbiParameter[],
  abiParameterKind extends AbiParameterKind = AbiParameterKind,
> = {
  [key in keyof abiParameters]: CofheAbiParameterToPrimitiveType<abiParameters[key], abiParameterKind>;
};

type CofheAbiComponentsToPrimitiveType<
  components extends readonly AbiParameter[],
  abiParameterKind extends AbiParameterKind,
> = components extends readonly []
  ? []
  : // Compare the original set of names to a "validated"
    // set where each name is coerced to a string and undefined|"" are excluded
    components[number]['name'] extends Exclude<components[number]['name'] & string, undefined | ''>
    ? // If all the original names are present, all tuple parameters are named so return as object
      {
        [component in components[number] as component['name'] & {}]: CofheAbiParameterToPrimitiveType<
          component,
          abiParameterKind
        >;
      }
    : // Otherwise, has unnamed tuple parameters so return as array
      {
        [key in keyof components]: CofheAbiParameterToPrimitiveType<components[key], abiParameterKind>;
      };

type CofheArrayToPrimitiveType<
  head extends FhenixInternalTypeMapUnion,
  size,
> = size extends keyof SolidityFixedArraySizeLookup
  ? Tuple<FhenixInternalTypeMap[head], SolidityFixedArraySizeLookup[size]>
  : readonly FhenixInternalTypeMap[head][];

type CofheAbiArrayToPrimitiveType<
  abiParameter extends AbiParameter | { name: string; type: unknown },
  abiParameterKind extends AbiParameterKind,
  head extends string,
  size,
> = size extends keyof SolidityFixedArraySizeLookup
  ? // Check if size is within range for fixed-length arrays, if so create a tuple.
    Tuple<
      CofheAbiParameterToPrimitiveType<Merge<abiParameter, { type: head }>, abiParameterKind>,
      SolidityFixedArraySizeLookup[size]
    >
  : // Otherwise, create an array. Tuples and arrays are created with `[${Size}]` popped off the end
    // and passed back into the function to continue reducing down to the basic types found in Step 1.
    readonly CofheAbiParameterToPrimitiveType<Merge<abiParameter, { type: head }>, abiParameterKind>[];

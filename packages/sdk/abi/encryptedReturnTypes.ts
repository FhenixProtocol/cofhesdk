import { type Primitive, type LiteralToPrimitive, FheTypes } from '../core/types.js';
import type { Abi, AbiFunction, ExtractAbiFunction, AbiParameter } from 'abitype';
import type {
  EncryptedReturnType,
  CofheAbiParametersToPrimitiveTypes,
  EBool,
  EAddress,
  EUint128,
  EUint16,
  EUint32,
  EUint64,
  EUint8,
} from './fhenixMap';
import {
  isAbiFunction,
  type IsUnion,
  type UnionToTuple,
  type ContractReturnType,
  extractArrayParameterType,
  tupleComponentsAreNamed,
} from './utils';

type FirstCofheReturnValue<T> = [T] extends [void]
  ? never
  : T extends readonly [infer Head, ...(readonly unknown[])]
    ? Head
    : T;

type FheTypeFromCofheReturnValue<T> = T extends { utype: infer U }
  ? U
  : T extends readonly (infer Element)[]
    ? FheTypeFromCofheReturnValue<Element>
    : never;

/**
 * Extracts the `FheTypes` of the first returned value of a CoFHE call.
 *
 * Examples:
 * - `returns (ebool)` -> `FheTypes.Bool`
 * - `returns (euint8, euint64)` -> `FheTypes.Uint8`
 * - `returns (euint16[])` -> `FheTypes.Uint16`
 */
export type CofheFirstReturnFheType<
  abi extends Abi | readonly unknown[] = Abi,
  functionName extends string = string,
  args extends readonly unknown[] | undefined = readonly unknown[] | undefined,
> = FheTypeFromCofheReturnValue<FirstCofheReturnValue<CofheReturnType<abi, functionName, args>>>;

/**
 * The result of a contract read with its encrypted outputs as `{ ctHash, utype }`: what
 * `transformEncryptedReturnTypes` returns. An `euint32` output is an `EUint32`; plain outputs keep
 * their usual types. Use it to type the data of a read from a CoFHE contract before decryption.
 */
export type CofheReturnType<
  abi extends Abi | readonly unknown[] = Abi,
  functionName extends string = string,
  args extends readonly unknown[] | undefined = readonly unknown[] | undefined,
  ///
  abiFunction extends AbiFunction = (
    abi extends Abi ? ExtractAbiFunction<abi, functionName> : AbiFunction
  ) extends infer abiFunction_ extends AbiFunction
    ? IsUnion<abiFunction_> extends true // narrow overloads by `args` by converting to tuple and filtering out overloads that don't match
      ? UnionToTuple<abiFunction_> extends infer abiFunctions extends readonly AbiFunction[]
        ? {
            [K in keyof abiFunctions]: (
              readonly unknown[] | undefined extends args // for functions that don't have inputs, `args` can be `undefined` so fallback to `readonly []`
                ? readonly []
                : args
            ) extends CofheAbiParametersToPrimitiveTypes<abiFunctions[K]['inputs'], 'inputs'>
              ? abiFunctions[K]
              : never;
          }[number] // convert back to union (removes `never` tuple entries: `['foo', never, 'bar'][number]` => `'foo' | 'bar'`)
        : never
      : abiFunction_
    : never,
  outputs extends readonly AbiParameter[] = abiFunction['outputs'],
  primitiveTypes extends readonly unknown[] = CofheAbiParametersToPrimitiveTypes<outputs, 'outputs'>,
> = [abiFunction] extends [never]
  ? unknown // `abiFunction` was not inferrable (e.g. `abi` declared as `Abi`)
  : readonly unknown[] extends primitiveTypes
    ? unknown // `abiFunction` was not inferrable (e.g. `abi` not const-asserted)
    : primitiveTypes extends readonly [] // unwrap `primitiveTypes`
      ? // biome-ignore lint/suspicious/noConfusingVoidType: <explanation>
        void // no outputs
      : primitiveTypes extends readonly [infer primitiveType]
        ? primitiveType // single output
        : primitiveTypes;

type EncryptedReturnTypeToReturnTypeMap<E extends EncryptedReturnType> = E extends EBool
  ? boolean
  : E extends EUint8
    ? bigint
    : E extends EUint16
      ? bigint
      : E extends EUint32
        ? bigint
        : E extends EUint64
          ? bigint
          : E extends EUint128
            ? bigint
            : E extends EAddress
              ? string
              : never;

type EncryptedReturnTypesToReturnTypes<T> = T extends Primitive
  ? LiteralToPrimitive<T>
  : T extends EncryptedReturnType
    ? EncryptedReturnTypeToReturnTypeMap<T>
    : {
        [K in keyof T]: EncryptedReturnTypesToReturnTypes<T[K]>;
      };

/**
 * The result of a contract read once its encrypted outputs are decrypted: an `EUint32` becomes a
 * `bigint`, an `EBool` a `boolean`, an `EAddress` a `string`. Use it to type the decrypted form of a
 * read, for example what a "read and decrypt" helper returns.
 */
export type CofheReturnTypePostTransform<
  abi extends Abi | readonly unknown[] = Abi,
  functionName extends string = string,
  args extends readonly unknown[] | undefined = readonly unknown[] | undefined,
> = EncryptedReturnTypesToReturnTypes<CofheReturnType<abi, functionName, args>>;

const ENCRYPTED_RETURN_TYPE_INTERNAL_TYPES = [
  'ebool',
  'euint8',
  'euint16',
  'euint32',
  'euint64',
  'euint128',
  'eaddress',
] as const;
type EncryptedReturnTypeInternalType = (typeof ENCRYPTED_RETURN_TYPE_INTERNAL_TYPES)[number];

type EncryptedReturnTypeInternalTypeToReturnTypeMap<T extends EncryptedReturnTypeInternalType> = T extends 'ebool'
  ? EBool
  : T extends 'euint8'
    ? EUint8
    : T extends 'euint16'
      ? EUint16
      : T extends 'euint32'
        ? EUint32
        : T extends 'euint64'
          ? EUint64
          : T extends 'euint128'
            ? EUint128
            : T extends 'eaddress'
              ? EAddress
              : never;

function transformSingleEncryptedReturnTypeToReturnType<T extends EncryptedReturnTypeInternalType>(
  internalType: T,
  data: string
): EncryptedReturnTypeInternalTypeToReturnTypeMap<T> {
  switch (internalType) {
    case 'ebool':
      return {
        ctHash: data,
        utype: FheTypes.Bool,
      } as EncryptedReturnTypeInternalTypeToReturnTypeMap<T>;
    case 'euint8':
      return {
        ctHash: data,
        utype: FheTypes.Uint8,
      } as EncryptedReturnTypeInternalTypeToReturnTypeMap<T>;
    case 'euint16':
      return {
        ctHash: data,
        utype: FheTypes.Uint16,
      } as EncryptedReturnTypeInternalTypeToReturnTypeMap<T>;
    case 'euint32':
      return {
        ctHash: data,
        utype: FheTypes.Uint32,
      } as EncryptedReturnTypeInternalTypeToReturnTypeMap<T>;
    case 'euint64':
      return {
        ctHash: data,
        utype: FheTypes.Uint64,
      } as EncryptedReturnTypeInternalTypeToReturnTypeMap<T>;
    case 'euint128':
      return {
        ctHash: data,
        utype: FheTypes.Uint128,
      } as EncryptedReturnTypeInternalTypeToReturnTypeMap<T>;
    case 'eaddress':
      return {
        ctHash: data,
        utype: FheTypes.Uint160,
      } as EncryptedReturnTypeInternalTypeToReturnTypeMap<T>;
    default:
      throw new Error(`Unknown encrypted return type: ${internalType}`);
  }
}

function transformArrayOfEncryptedReturnTypesToReturnTypes<T extends EncryptedReturnTypeInternalType>(
  internalType: T,
  size: string | undefined,
  data: string[]
): EncryptedReturnTypeInternalTypeToReturnTypeMap<T>[] {
  // Ensure data is an array
  if (!Array.isArray(data)) {
    throw new Error('Data must be an array');
  }

  // Ensure length of fixed length tuple matches the length of the data array
  if (size != null && size !== '' && parseInt(size) !== data.length) {
    throw new Error(`Array size mismatch: ${size} !== ${data.length}`);
  }

  // Transform each item in the data array into an return type
  return data.map((item) => transformSingleEncryptedReturnTypeToReturnType(internalType, item));
}

function internalTypeIsEncryptedReturnType(internalType: string): internalType is EncryptedReturnTypeInternalType {
  return ENCRYPTED_RETURN_TYPE_INTERNAL_TYPES.includes(internalType as any);
}

/**
 * The overload the read was made with. Overloads are listed in selector order, so the first entry
 * with that name may be another overload with other outputs. Picks by argument count; overloads
 * left with the same outputs are interchangeable here. Throws if the args still leave overloads
 * whose outputs differ, rather than transforming the result against the wrong ones.
 */
function getOutputFunction(abi: readonly unknown[], functionName: string, args: readonly unknown[] | undefined) {
  const overloads = abi.filter((item): item is AbiFunction => isAbiFunction(item) && item.name === functionName);
  if (overloads.length <= 1 || args == null) return overloads[0];

  const candidates = overloads.filter((fn) => fn.inputs.length === args.length);
  const outputs = new Set(candidates.map((fn) => JSON.stringify(fn.outputs)));
  if (outputs.size !== 1) {
    throw new Error(
      `Function ${functionName} is overloaded and ${args.length} argument(s) do not select a single overload`
    );
  }
  return candidates[0];
}

/**
 * Wraps the encrypted values in a read result as `{ ctHash, utype }`. Pass the call's `args` when
 * the function is overloaded, so the outputs come from the overload that was called.
 */
export function transformEncryptedReturnTypes<TAbi extends Abi, TFunctionName extends string>(
  abi: TAbi,
  functionName: TFunctionName,
  data: ContractReturnType<TAbi, TFunctionName>,
  args?: readonly unknown[]
): CofheReturnType<TAbi, TFunctionName> {
  const abiFunction = getOutputFunction(abi, functionName, args);
  const outputs = abiFunction?.outputs;
  if (abiFunction == null || outputs == null) {
    throw new Error(`Function ${functionName} not found in ABI`);
  }
  const outputsLength = outputs.length;

  function processParameter(param: AbiParameter, value: unknown): unknown {
    const [typeHead, typeSize] = extractArrayParameterType(param.type);
    const [internalTypeHead, internalTypeSize] = extractArrayParameterType(param.internalType);

    // Is encrypted return type
    if (internalTypeHead != null && internalTypeIsEncryptedReturnType(internalTypeHead)) {
      // Is single encrypted return type
      if (internalTypeSize == null) {
        return transformSingleEncryptedReturnTypeToReturnType(internalTypeHead, value as string);
      }

      // Is array of encrypted return types
      if (internalTypeSize != null) {
        return transformArrayOfEncryptedReturnTypesToReturnTypes(internalTypeHead, internalTypeSize, value as string[]);
      }
    }

    // Tuple but not an encrypted return type (recursive case)
    if (typeHead === 'tuple') {
      if ('components' in param && Array.isArray(param.components)) {
        const components = param.components;

        const processTuple = (tupleValue: unknown): unknown => {
          if (tupleComponentsAreNamed(components)) {
            const valueObj = tupleValue as Record<string, unknown>;
            const result: Record<string, unknown> = {};

            components.forEach((component) => {
              const componentName = component.name;
              if (componentName) {
                const componentValue = valueObj[componentName];
                if (componentValue !== undefined) {
                  result[componentName] = processParameter(component, componentValue);
                }
              }
            });

            return result;
          }

          if (!Array.isArray(tupleValue)) {
            throw new Error('Expected an array value for tuple with unnamed components');
          }

          return components.map((component, index) => processParameter(component, tupleValue[index]));
        };

        // `tuple[]` / `tuple[N]`: transform each element as its own tuple. Treating the
        // array itself as one tuple would look up named components on the array object,
        // find none, and collapse the whole result to `{}`.
        if (typeSize != null) {
          if (!Array.isArray(value)) {
            throw new Error(`Expected an array value for ${param.type}`);
          }
          if (typeSize !== '' && parseInt(typeSize) !== value.length) {
            throw new Error(`Array size mismatch: ${typeSize} !== ${value.length}`);
          }
          return value.map(processTuple);
        }

        return processTuple(value);
      }

      return value;
    }

    // Not an encrypted return type, return original value
    return value;
  }

  // Process results (array case)
  if (outputsLength > 1) {
    if (!Array.isArray(data)) {
      throw new Error('Data must be an array');
    }
    if (outputsLength !== data.length) {
      throw new Error(`Mismatch in outputs length: ${outputsLength} !== ${data.length}`);
    }
    return data.map((item, index) => {
      return processParameter(outputs[index], item);
    }) as CofheReturnType<TAbi, TFunctionName>;
  }

  // Process retuls (single item case)
  return processParameter(outputs[0], data) as CofheReturnType<TAbi, TFunctionName>;
}

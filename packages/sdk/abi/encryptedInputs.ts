import {
  Encryptable,
  type AnyExternalHash,
  type EncryptableAddress,
  type EncryptableBool,
  type EncryptableItem,
  type EncryptableUint128,
  type EncryptableUint16,
  type EncryptableUint32,
  type EncryptableUint64,
  type EncryptableUint8,
  type ExternalAddressHash,
  type ExternalBoolHash,
  type ExternalUint128Hash,
  type ExternalUint16Hash,
  type ExternalUint32Hash,
  type ExternalUint64Hash,
  type ExternalUint8Hash,
  type LiteralToPrimitive,
  type Primitive,
} from '../core/types.js';
import type { Abi, AbiFunction, AbiParameter, ExtractAbiFunction } from 'abitype';
import { CofheError, CofheErrorCode } from '../core/error.js';
import type { CofheAbiParametersToPrimitiveTypes } from './fhenixMap';
import {
  extractArrayParameterType,
  isAbiFunction,
  type MaybeExtractArrayParameterType,
  type MaybePartialBy,
  type ReadonlyWiden,
  tupleComponentsAreNamed,
} from './utils';

/**
 * The arguments of a contract function as the contract takes them: each encrypted parameter as its
 * hash, and the signature argument included. This is the type of `args` in what `client.encryptCallArgs`
 * returns. Use it to type arguments that are ready for `writeContract`.
 *
 * @example
 * // function add(uint256 a, externalEuint32 b, bytes signature)
 * type Args = CofheInputArgs<typeof abi, 'add'>; // readonly [bigint, ExternalUint32Hash, `0x${string}`]
 */
export type CofheInputArgs<abi extends Abi | readonly unknown[] = Abi, functionName extends string = string> = GetArgs<
  abi,
  functionName
>['args'];

type ExternalHashToInputMap<E extends AnyExternalHash> = E extends ExternalBoolHash
  ? EncryptableBool['data']
  : E extends ExternalUint8Hash
    ? EncryptableUint8['data']
    : E extends ExternalUint16Hash
      ? EncryptableUint16['data']
      : E extends ExternalUint32Hash
        ? EncryptableUint32['data']
        : E extends ExternalUint64Hash
          ? EncryptableUint64['data']
          : E extends ExternalUint128Hash
            ? EncryptableUint128['data']
            : E extends ExternalAddressHash
              ? EncryptableAddress['data']
              : never;

// Note: AnyExternalHash is checked before Primitive - the branded hash types are structurally
// `0x${string}` (a subtype of `string`, which is itself a Primitive), so Primitive must not be
// checked first or every hash would be (incorrectly) widened via LiteralToPrimitive instead.
type EncryptedInputsToInputs<T> = T extends AnyExternalHash
  ? ExternalHashToInputMap<T>
  : T extends Primitive
    ? LiteralToPrimitive<T>
    : {
        [K in keyof T]: EncryptedInputsToInputs<T[K]>;
      };

/**
 * The args of a function as a caller of `encryptCallArgs` writes them: without the signature, which the
 * SDK fills in. A function with no encrypted inputs keeps all its args. A function whose layout is
 * not the expected one has no valid args, so this is `never`.
 */
// prettier-ignore
type ArgsWithoutSignature<params extends readonly AbiParameter[], args> =
  SignatureSlotIndex<params> extends infer slot
    ? slot extends number                  ? (args extends readonly unknown[] ? DropByIndex<args, slot> : args)
    : slot extends 'no-encrypted-inputs'   ? args
    : slot extends 'unknown-until-runtime' ? args
    :                                        never
    : never;

/**
 * Why a function does not have the layout `encryptCallArgs` expects. The layout is stated in the README
 * under "Which functions `encryptCallArgs` handles".
 *
 * - `no-encrypted-inputs`: nothing in the function is an `external*` parameter. Nothing is wrong
 *   with it, and it needs no encryption.
 * - `encrypted-inputs-not-adjacent`: another parameter sits between two encrypted inputs.
 * - `no-signature-after-encrypted-inputs`: the last encrypted input is the last parameter.
 * - `not-bytes-after-encrypted-inputs`: the parameter after the last encrypted input is not `bytes`.
 */
export type SignatureLayoutProblem =
  | 'no-encrypted-inputs'
  | 'encrypted-inputs-not-adjacent'
  | 'no-signature-after-encrypted-inputs'
  | 'not-bytes-after-encrypted-inputs';

/**
 * Where a function takes its signature: the index of the `bytes` parameter right after its encrypted
 * inputs, or the reason there is no such parameter. It is worked out in the three steps below.
 *
 * It cannot tell whether that `bytes` really is the signature: in an ABI a signature is a plain
 * `bytes`. For `f(externalEuint32 a, bytes data, bytes signature)` it answers 1.
 *
 * The result is one of three things:
 * - a number, the index of the signature parameter;
 * - a `SignatureLayoutProblem`, the reason the layout is not the expected one;
 * - `'unknown-until-runtime'`, for parameters that are not a known list, such as those of an ABI
 *   typed as `Abi`. `locateSignatureSlot` decides when the call is made.
 *
 * @example
 * // function add(uint256 id, externalEuint32 a, externalEuint32 b, bytes signature, bool flag)
 * type Slot = SignatureSlotIndex<AddInputs>; // 3
 */
export type SignatureSlotIndex<params extends readonly AbiParameter[]> =
  // `params extends unknown` judges each member of a union on its own. An overloaded name gives one.
  params extends unknown
    ? IsListOfUnknownLength<params> extends true
      ? // Nothing to inspect. Whether there is a signature, and where, is found when the call is made.
        'unknown-until-runtime'
      : SignatureIndexOrProblem<Layout<KindsOfParams<params>>>
    : never;

/**
 * Why `encryptCallArgs` cannot handle a function, as a sentence, or `never` if it can. `encryptCallArgs` uses
 * it to make the compiler report the sentence at the function's name.
 *
 * An overloaded name is handled when at least one of its overloads has the expected layout.
 *
 * @example
 * // function missing(externalEuint32 amount)
 * type Problem = EncryptCallProblem<typeof abi, 'missing'>;
 * // 'encryptCallArgs cannot handle "missing": no parameter follows its encrypted inputs to take the signature'
 */
export type EncryptCallProblem<
  abi extends Abi | readonly unknown[],
  functionName extends string,
  abiFunction extends AbiFunction = abi extends Abi ? ExtractAbiFunction<abi, functionName> : AbiFunction,
> =
  SignatureSlotIndex<abiFunction['inputs']> extends infer slot
    ? // Is every answer a problem? For an overloaded name there is one answer per overload.
      [Exclude<slot, SignatureLayoutProblem>] extends [never]
      ? slot extends SignatureLayoutProblem
        ? LayoutProblemInWords<functionName, slot>
        : never
      : never
    : never;

/** What is wrong with the function, for each `SignatureLayoutProblem`. Ends a sentence that names the function. */
const LAYOUT_PROBLEM_IN_WORDS = {
  'no-encrypted-inputs': 'it has no encrypted inputs',
  'encrypted-inputs-not-adjacent': 'another parameter sits between two of its encrypted inputs',
  'no-signature-after-encrypted-inputs': 'no parameter follows its encrypted inputs to take the signature',
  'not-bytes-after-encrypted-inputs':
    'the parameter after its encrypted inputs is not `bytes`, so it cannot take the signature',
} as const satisfies Record<SignatureLayoutProblem, string>;

const USE_ENCRYPT_INPUTS = 'Use client.encryptInputs and place the results in the args yourself.';

/** What to do instead, for each `SignatureLayoutProblem`. */
const WHAT_TO_DO_INSTEAD = {
  'no-encrypted-inputs':
    "Call the contract directly. If the function does take encrypted inputs, pass the ABI from the compiler's output.",
  'encrypted-inputs-not-adjacent': USE_ENCRYPT_INPUTS,
  'no-signature-after-encrypted-inputs': USE_ENCRYPT_INPUTS,
  'not-bytes-after-encrypted-inputs': USE_ENCRYPT_INPUTS,
} as const satisfies Record<SignatureLayoutProblem, string>;

/** The section of the guide shipped with the package that covers these refusals. */
const LAYOUT_GUIDE = 'node_modules/@cofhe/sdk/skills/cofhe-errors/SKILL.md#encryptcallargs-cannot-handle-a-function';

/**
 * A `SignatureLayoutProblem` as the compiler shows it: what is wrong with the function, what to do
 * instead, and where the guide is. Built from the same words as the error thrown at runtime.
 */
type LayoutProblemInWords<
  functionName extends string,
  problem extends SignatureLayoutProblem,
> = `encryptCallArgs cannot handle "${functionName}": ${(typeof LAYOUT_PROBLEM_IN_WORDS)[problem]}. ${(typeof WHAT_TO_DO_INSTEAD)[problem]} Guide: ${typeof LAYOUT_GUIDE}`;

// Step 1. Say what kind each parameter is.

/** What a parameter is, as far as the layout goes. */
type ParamKind = 'encrypted' | 'bytes' | 'other';

// prettier-ignore
type KindOfParam<param extends AbiParameter> =
  ParamHasExternalInput<param> extends true ? 'encrypted'
  : param['type'] extends 'bytes'           ? 'bytes'
  :                                           'other';

/**
 * The parameters of a function as a list of kinds.
 *
 * @example
 * // function add(uint256 id, externalEuint32 a, externalEuint32 b, bytes signature, bool flag)
 * type Kinds = KindsOfParams<AddInputs>; // readonly ['other', 'encrypted', 'encrypted', 'bytes', 'other']
 */
type KindsOfParams<params extends readonly AbiParameter[]> = {
  [index in keyof params]: params[index] extends AbiParameter ? KindOfParam<params[index]> : never;
};

// Step 2. Cut the kinds into what comes before the encrypted inputs, the encrypted inputs, and what comes after.

type LayoutParts = {
  before: readonly unknown[];
  encrypted: readonly unknown[];
  after: readonly unknown[];
};

/**
 * A list of kinds cut into three parts: what comes before the first encrypted input, the encrypted
 * inputs that follow one another from there, and everything after them.
 *
 * @example
 * // ['other', 'encrypted', 'encrypted', 'bytes', 'other']
 * // { before: ['other']; encrypted: ['encrypted', 'encrypted']; after: ['bytes', 'other'] }
 */
type Layout<kinds extends readonly unknown[]> =
  AfterLeading<kinds, 'bytes' | 'other'> extends infer fromFirstEncrypted extends readonly unknown[]
    ? {
        before: Leading<kinds, 'bytes' | 'other'>;
        encrypted: Leading<fromFirstEncrypted, 'encrypted'>;
        after: AfterLeading<fromFirstEncrypted, 'encrypted'>;
      }
    : never;

// Step 3. Read the answer off the three parts.

/**
 * The layout rule, one outcome per line. The first line that applies decides.
 *
 * The result is one of two things:
 * - a number, the index of the signature parameter, when the layout is the expected one;
 * - a `SignatureLayoutProblem`, the reason, when it is not.
 *
 * `locateSignatureSlot` is the same list at runtime.
 *
 * @example
 * // { before: ['other']; encrypted: ['encrypted', 'encrypted']; after: ['bytes', 'other'] }  ->  3
 * // { before: []; encrypted: ['encrypted']; after: ['other'] }  ->  'not-bytes-after-encrypted-inputs'
 */
// prettier-ignore
type SignatureIndexOrProblem<layout extends LayoutParts> =
  // No parameter is encrypted.
    layout['encrypted'] extends readonly []            ? 'no-encrypted-inputs'
  // Another encrypted input comes later, so something sits between two of them.
  : 'encrypted' extends layout['after'][number]        ? 'encrypted-inputs-not-adjacent'
  // Nothing comes after the encrypted inputs.
  : layout['after'] extends readonly []                ? 'no-signature-after-encrypted-inputs'
  // A `bytes` comes right after them: the signature. The result is its index, a number: as many as there are parameters before it.
  : StartsWith<layout['after'], 'bytes'> extends true  ? CountOf<layout['before'], layout['encrypted']>
  // Something else comes right after them.
  :                                                      'not-bytes-after-encrypted-inputs';

// Small helpers for the steps above.

/** The elements at the start of a tuple that are `kind`. */
type Leading<kinds extends readonly unknown[], kind> = kinds extends readonly [infer first, ...infer rest]
  ? first extends kind
    ? [first, ...Leading<rest, kind>]
    : []
  : [];

/** A tuple without the elements at its start that are `kind`. */
type AfterLeading<kinds extends readonly unknown[], kind> = kinds extends readonly [infer first, ...infer rest]
  ? first extends kind
    ? AfterLeading<rest, kind>
    : kinds
  : [];

/** Does the list start with `kind`? */
type StartsWith<kinds extends readonly unknown[], kind> = kinds extends readonly [kind, ...unknown[]] ? true : false;

/**
 * How many elements two lists have together, as a number: 3 for `['other']` and
 * `['encrypted', 'encrypted']`. Types cannot add, so the lists are joined and the length of the
 * result is read.
 */
type CountOf<first extends readonly unknown[], second extends readonly unknown[]> = [...first, ...second]['length'];

/**
 * Is this a general list, such as `AbiParameter[]`, and not a known one, such as the parameters of a
 * function in an ABI written `as const`? A known list has an exact length, 5 for instance. A general
 * one has the length `number`. An ABI typed as `Abi` or read from a file at runtime gives general lists.
 */
type IsListOfUnknownLength<list extends readonly unknown[]> = number extends list['length'] ? true : false;

/** A tuple without the element at `index`. */
type DropByIndex<
  tuple extends readonly unknown[],
  index extends number,
  counter extends readonly unknown[] = [],
> = tuple extends readonly [infer head, ...infer rest]
  ? counter['length'] extends index
    ? readonly [...rest]
    : readonly [head, ...DropByIndex<rest, index, [...counter, unknown]>]
  : tuple;

const EXTERNAL_INPUT_INTERNAL_TYPES = [
  'externalEbool',
  'externalEuint8',
  'externalEuint16',
  'externalEuint32',
  'externalEuint64',
  'externalEuint128',
  'externalEaddress',
] as const;
type ExternalInputInternalType = (typeof EXTERNAL_INPUT_INTERNAL_TYPES)[number];

/** Type-level: does this ABI parameter carry (or, if a tuple, recursively contain) an `external*` input? */
type ParamHasExternalInput<param extends AbiParameter> =
  MaybeExtractArrayParameterType<param['internalType']> extends [infer head extends string, any]
    ? head extends ExternalInputInternalType
      ? true
      : // A struct array (`tuple[]` / `tuple[N]`) lands here too, with `head` the struct's own
        // internalType. Falling through to the components keeps `Order[]` visible as carrying
        // encrypted inputs, the way the runtime `paramHasExternalInput` already sees it.
        ParamComponentsHaveExternalInput<param>
    : param['internalType'] extends ExternalInputInternalType
      ? true
      : ParamComponentsHaveExternalInput<param>;

/** Recurses into a parameter's `components`, for tuples at any array depth. */
type ParamComponentsHaveExternalInput<param extends AbiParameter> = param extends {
  components: infer components extends readonly AbiParameter[];
}
  ? ParamsHaveExternalInput<components>
  : false;

type ParamsHaveExternalInput<params extends readonly AbiParameter[]> = params extends readonly [
  infer Head extends AbiParameter,
  ...infer Rest extends readonly AbiParameter[],
]
  ? ParamHasExternalInput<Head> extends true
    ? true
    : ParamsHaveExternalInput<Rest>
  : false;

/**
 * The args of a function as a caller of `encryptCallArgs` writes them: plain values where the contract
 * takes encrypted ones, and no signature. The SDK encrypts the values and fills in the signature.
 *
 * `never` for a function whose layout is not the one `encryptCallArgs` expects: see
 * `SignatureLayoutProblem`.
 *
 * @example
 * // function add(uint256 a, externalEuint32 b, bytes signature)
 * type Args = CofheInputArgsPreTransform<typeof abi, 'add'>; // readonly [bigint, bigint | string]
 */
export type CofheInputArgsPreTransform<
  abi extends Abi | readonly unknown[] = Abi,
  functionName extends string = string,
  abiFunction extends AbiFunction = abi extends Abi ? ExtractAbiFunction<abi, functionName> : AbiFunction,
> = EncryptedInputsToInputs<ArgsWithoutSignature<abiFunction['inputs'], CofheInputArgs<abi, functionName>>>;

/// GetArgs from abitype (not exported from abitype)
type GetArgs<
  abi extends Abi | readonly unknown[] = Abi, // `readonly unknown[]` allows for non-const asserted types
  functionName extends string = string,
  args extends readonly unknown[] | undefined = readonly [],
  ///
  abiFunction extends AbiFunction = abi extends Abi ? ExtractAbiFunction<abi, functionName> : AbiFunction,
  primitiveTypes = CofheAbiParametersToPrimitiveTypes<abiFunction['inputs']>,
  args_ =
    | primitiveTypes // show all values
    | (abi extends Abi
        ? args extends primitiveTypes // infer value (if valid)
          ? primitiveTypes extends args // make sure `args` exactly matches `primitiveTypes` (e.g. avoid `args: readonly [{ foo: string; bar: number; }] | readonly [{ foo: string; }]`)
            ? // make inferred value of `args` match `primitiveTypes` (e.g. avoid union `args: readonly [123n] | readonly [bigint]`)
              ReadonlyWiden<args>
            : never
          : never
        : never)
    | (Abi extends abi ? readonly unknown[] : never), // fallback if `abi` is declared as `Abi`
> = MaybePartialBy<{ args: args_ }, readonly [] extends primitiveTypes ? 'args' : Abi extends abi ? 'args' : string>;

function internalTypeIsExternalInput(internalType: string): internalType is ExternalInputInternalType {
  return EXTERNAL_INPUT_INTERNAL_TYPES.includes(internalType as any);
}

/**
 * Resolves `functionName` to a single ABI entry. When the name is overloaded, the
 * overload is chosen by argument count: `args` leaves out the batch signature slot, so
 * an overload with `external*` inputs takes one ABI parameter more than it gets args.
 * Overloads with `external*` inputs win, since these helpers only run for calls that
 * are being encrypted. Solidity tooling sorts overloads by selector, so the first
 * entry by name is often the plaintext one.
 */
function getInputFunction(abi: readonly unknown[], functionName: string, args: readonly unknown[]) {
  const overloads = abi.filter((item): item is AbiFunction => isAbiFunction(item) && item.name === functionName);
  if (overloads.length <= 1) return overloads[0];

  const hasExternalInputs = (fn: AbiFunction) => fn.inputs.some((input) => paramHasExternalInput(input));
  const byArity = overloads.filter((fn) => fn.inputs.length - (hasExternalInputs(fn) ? 1 : 0) === args.length);
  const encrypted = byArity.filter(hasExternalInputs);
  const candidates = encrypted.length > 0 ? encrypted : byArity;

  if (candidates.length !== 1) {
    throw new Error(
      `Function ${functionName} is overloaded and ${args.length} argument(s) do not select a single overload`
    );
  }
  return candidates[0];
}

/**
 * The names of a function's parameters that are encrypted inputs, in order. A parameter without a
 * name is given by its position, as `#2`. Empty for a function with no encrypted inputs.
 * `args` picks the overload, as it does for `extractEncryptableValues`.
 */
export function encryptedParameterNames(
  abi: readonly unknown[],
  functionName: string,
  args: readonly unknown[]
): string[] {
  const inputs = getInputFunction(abi, functionName, args)?.inputs ?? [];
  return inputs.flatMap((input, index) =>
    paramHasExternalInput(input) ? [input.name ? input.name : `#${index}`] : []
  );
}

function paramHasExternalInput(param: AbiParameter): boolean {
  const [internalTypeHead] = extractArrayParameterType(param.internalType);
  if (internalTypeHead != null && internalTypeIsExternalInput(internalTypeHead)) return true;
  if ('components' in param && Array.isArray(param.components)) {
    return param.components.some((component) => paramHasExternalInput(component));
  }
  return false;
}

function transformSingleExternalToEncryptable(internalType: ExternalInputInternalType, data: unknown): EncryptableItem {
  switch (internalType) {
    case 'externalEbool':
      return Encryptable.bool(data as boolean);
    case 'externalEuint8':
      return Encryptable.uint8(data as string | bigint);
    case 'externalEuint16':
      return Encryptable.uint16(data as string | bigint);
    case 'externalEuint32':
      return Encryptable.uint32(data as string | bigint);
    case 'externalEuint64':
      return Encryptable.uint64(data as string | bigint);
    case 'externalEuint128':
      return Encryptable.uint128(data as string | bigint);
    case 'externalEaddress':
      return Encryptable.address(data as string | bigint);
    default:
      throw new Error(`Unknown external input type: ${internalType}`);
  }
}

function transformArrayOfExternalsToEncryptables(
  internalType: ExternalInputInternalType,
  size: string | undefined,
  data: unknown
): EncryptableItem[] {
  if (!Array.isArray(data)) {
    throw new Error('Data must be an array');
  }

  if (size != null && size !== '' && parseInt(size) !== data.length) {
    throw new Error(`Array size mismatch: ${size} !== ${data.length}`);
  }

  return data.map((item) => transformSingleExternalToEncryptable(internalType, item));
}

/**
 * Extracts encryptable values from function arguments based on the ABI.
 * Transforms raw data values into EncryptableItem objects that can be passed to the encrypt function.
 *
 * @param abi - The ABI containing the function definition
 * @param functionName - Name of the function
 * @param args - Function arguments in the format of CofheInputArgsPreTransform (raw data values;
 *   if the function has `external*` inputs, the trailing batch-signature slot is NOT included)
 * @returns Array of EncryptableItem objects ready for encryption, in ABI parameter order
 */
export function extractEncryptableValues<TAbi extends Abi, TFunctionName extends string>(
  abi: TAbi,
  functionName: TFunctionName,
  args: CofheInputArgsPreTransform<TAbi, TFunctionName>
): EncryptableItem[] {
  if (!Array.isArray(args)) {
    throw new Error('Arguments must be an array');
  }

  const abiFunction = getInputFunction(abi, functionName, args);
  const inputs = abiFunction?.inputs;
  if (abiFunction == null || inputs == null) {
    throw new Error(`Function ${functionName} not found in ABI`);
  }

  const signatureSlotIndex = findSignatureSlotIndex(inputs, functionName);

  // Collect encrypted values as EncryptableItem objects in order (flat array)
  const encryptableItems: EncryptableItem[] = [];

  function processParameter(param: AbiParameter, value: unknown): void {
    const [typeHead, typeSize] = extractArrayParameterType(param.type);
    const [internalTypeHead, internalTypeSize] = extractArrayParameterType(param.internalType);

    // Bare external input (e.g. `externalEuint32`, type: 'bytes32')
    if (typeSize == null && internalTypeHead != null && internalTypeIsExternalInput(internalTypeHead)) {
      encryptableItems.push(transformSingleExternalToEncryptable(internalTypeHead, value));
      return;
    }

    // Array of external inputs (e.g. `externalEuint32[]`/`externalEuint32[2]`, type: 'bytes32[]'/'bytes32[2]')
    if (typeSize != null && internalTypeHead != null && internalTypeIsExternalInput(internalTypeHead)) {
      const encryptables = transformArrayOfExternalsToEncryptables(internalTypeHead, typeSize, value);
      encryptableItems.push(...encryptables);
      return;
    }

    // Tuple recursive case (struct that may itself contain external inputs)
    if (typeHead === 'tuple') {
      if ('components' in param && Array.isArray(param.components)) {
        const components = param.components;

        const processTuple = (tupleValue: unknown): void => {
          if (tupleComponentsAreNamed(components)) {
            const valueObj = tupleValue as Record<string, unknown>;
            components.forEach((component) => {
              processParameter(component, valueObj[component.name]);
            });
            return;
          }

          if (!Array.isArray(tupleValue)) {
            throw new Error('Expected an array value for tuple with unnamed components');
          }

          components.forEach((component, index) => {
            processParameter(component, tupleValue[index]);
          });
        };

        // `tuple[]` / `tuple[N]`: walk each element as its own tuple. Treating the array
        // itself as one tuple would look up named components on the array object, find
        // none, and hand `undefined` to the encryptable transform.
        if (typeSize != null) {
          if (!Array.isArray(value)) {
            throw new Error(`Expected an array value for ${param.type}`);
          }
          if (typeSize !== '' && parseInt(typeSize) !== value.length) {
            throw new Error(`Array size mismatch: ${typeSize} !== ${value.length}`);
          }
          value.forEach(processTuple);
          return;
        }

        processTuple(value);
      }
      return;
    }

    // Not an external input, and cannot contain one
    return;
  }

  // Process all inputs, skipping the batch-signature slot (nothing to extract there). `args` is the
  // pre-transform tuple, which omits that slot, so its indices lag by one past the signature.
  let argIndex = 0;
  inputs.forEach((input, index) => {
    if (index === signatureSlotIndex) return;
    const arg = args[argIndex];
    if (arg == null) {
      throw new Error(`Argument ${argIndex} is undefined`);
    }
    argIndex++;
    processParameter(input, arg);
  });

  return encryptableItems;
}

function kindOfParam(param: AbiParameter): ParamKind {
  if (paramHasExternalInput(param)) return 'encrypted';
  return param.type === 'bytes' ? 'bytes' : 'other';
}

/** How many elements at the start of a list pass the test. */
function countLeading<T>(items: readonly T[], test: (item: T) => boolean): number {
  const firstFailing = items.findIndex((item) => !test(item));
  return firstFailing === -1 ? items.length : firstFailing;
}

/**
 * Where a function takes its signature: the index of the `bytes` parameter right after its encrypted
 * inputs, or the reason there is no such parameter. The type `SignatureSlotIndex` at runtime: the
 * same three parts, and the same outcomes in the same order.
 */
export function locateSignatureSlot(inputs: readonly AbiParameter[]): number | SignatureLayoutProblem {
  const kinds = inputs.map(kindOfParam);
  const before = countLeading(kinds, (kind) => kind !== 'encrypted');
  const encrypted = countLeading(kinds.slice(before), (kind) => kind === 'encrypted');
  const after = kinds.slice(before + encrypted);

  if (encrypted === 0) return 'no-encrypted-inputs';
  if (after.includes('encrypted')) return 'encrypted-inputs-not-adjacent';
  if (after.length === 0) return 'no-signature-after-encrypted-inputs';
  if (after[0] === 'bytes') return before + encrypted;
  return 'not-bytes-after-encrypted-inputs';
}

/**
 * The index of the signature parameter, or -1 for a function with no encrypted inputs. Throws for a
 * function whose layout is not the expected one.
 */
function findSignatureSlotIndex(inputs: readonly AbiParameter[], functionName: string): number {
  const slot = locateSignatureSlot(inputs);
  if (typeof slot === 'number') return slot;
  // Not an error here: the caller decides what a function without encrypted inputs means.
  if (slot === 'no-encrypted-inputs') return -1;

  throw new CofheError({
    code: CofheErrorCode.InvalidArgument,
    message: `encryptCallArgs cannot handle "${functionName}": ${LAYOUT_PROBLEM_IN_WORDS[slot]}`,
    hint: WHAT_TO_DO_INSTEAD[slot],
    context: {
      functionName,
      reason: slot,
      parameters: inputs.map((input) => input.internalType ?? input.type),
    },
  });
}

/**
 * Re-inserts encrypted values back into function arguments based on the ABI.
 * Takes the batch-verified result (per-input hashes, in order, followed by the single shared
 * signature) and the original args structure, and produces the final call args: each `external*`
 * position gets its corresponding hash, and the trailing `bytes` parameter gets the signature.
 *
 * This function mirrors the extraction logic in extractEncryptableValues, ensuring values
 * are inserted in the exact same order and locations where they were extracted.
 *
 * @param abi - The ABI containing the function definition
 * @param functionName - Name of the function
 * @param args - Original function arguments in the format of CofheInputArgsPreTransform
 * @param encryptedResult - `[...hashes, signature]`, as returned by `EncryptInputsBuilder.execute()`
 * @returns Function arguments with encrypted values inserted (format of CofheInputArgs)
 */
export function insertEncryptedValues<TAbi extends Abi, TFunctionName extends string>(
  abi: TAbi,
  functionName: TFunctionName,
  args: CofheInputArgsPreTransform<TAbi, TFunctionName>,
  encryptedResult: readonly `0x${string}`[]
): CofheInputArgs<TAbi, TFunctionName> {
  if (!Array.isArray(args)) {
    throw new Error('Arguments must be an array');
  }

  const abiFunction = getInputFunction(abi, functionName, args);
  const inputs = abiFunction?.inputs;
  if (abiFunction == null || inputs == null) {
    throw new Error(`Function ${functionName} not found in ABI`);
  }

  const signatureSlotIndex = findSignatureSlotIndex(inputs, functionName);
  const hasExternalInputs = signatureSlotIndex !== -1;

  const hashes = hasExternalInputs ? encryptedResult.slice(0, -1) : [];
  const signature = hasExternalInputs ? encryptedResult[encryptedResult.length - 1] : undefined;

  // Track position in the hashes array
  let hashIndex = 0;

  function processParameter(param: AbiParameter, value: unknown): unknown {
    const [typeHead, typeSize] = extractArrayParameterType(param.type);
    const [internalTypeHead] = extractArrayParameterType(param.internalType);

    // Bare external input - substitute its hash
    if (typeSize == null && internalTypeHead != null && internalTypeIsExternalInput(internalTypeHead)) {
      if (hashIndex >= hashes.length) {
        throw new Error(`Not enough encrypted hashes: expected at least ${hashIndex + 1}, got ${hashes.length}`);
      }
      const hash = hashes[hashIndex];
      hashIndex++;
      return hash;
    }

    // Array of external inputs - substitute the corresponding slice of hashes
    if (typeSize != null && internalTypeHead != null && internalTypeIsExternalInput(internalTypeHead)) {
      const arrayLength = Array.isArray(value) ? value.length : 0;
      if (arrayLength === 0) {
        return [];
      }

      if (hashIndex + arrayLength > hashes.length) {
        throw new Error(
          `Not enough encrypted hashes: expected at least ${hashIndex + arrayLength}, got ${hashes.length}`
        );
      }

      const hashArray = hashes.slice(hashIndex, hashIndex + arrayLength);
      hashIndex += arrayLength;
      return hashArray;
    }

    // Tuple recursive case (struct that may itself contain external inputs)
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

        // `tuple[]` / `tuple[N]`: rebuild each element as its own tuple, in the same order
        // extractEncryptableValues walked them, so the hashes line up. Treating the array as
        // one tuple would consume no hashes and collapse the argument to `{}`.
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

    // Not an external input, return original value
    return value;
  }

  // Rebuild the full arg list; the signature slot is injected directly. `args` omits that slot, so
  // its indices lag by one past the signature position.
  let argIndex = 0;
  const result = inputs.map((input, index) => {
    if (index === signatureSlotIndex) {
      return signature;
    }
    const arg = args[argIndex];
    if (arg == null) {
      throw new Error(`Argument ${argIndex} is undefined`);
    }
    argIndex++;
    return processParameter(input, arg);
  });

  // Verify we used all encrypted hashes
  if (hashIndex !== hashes.length) {
    throw new Error(`Mismatch in encrypted hashes count: used ${hashIndex}, but provided ${hashes.length}`);
  }

  return result as CofheInputArgs<TAbi, TFunctionName>;
}

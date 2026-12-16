// The args of `client.encryptCallArgs`: a function that takes the proof and returns every argument, with
// the proof in the `bytes` parameter right after the encrypted inputs.
//
//   args: (proof) => [100n, 50n, proof, true]
//
// The proof has one place: the `bytes` parameter right after the encrypted inputs, the layout stated in
// the README under "Which functions `encryptCallArgs` handles". The caller writes the proof there, and
// the SDK checks that it is there and nowhere else. A function with another layout is refused.
import type { Abi, AbiFunction, AbiParameter, ExtractAbiFunction } from 'abitype';
import { CofheError, CofheErrorCode } from '../core/error.js';
import type { EncryptableItem } from '../core/types.js';
import {
  internalTypeIsExternalInput,
  locateSignatureSlot,
  paramHasExternalInput,
  transformSingleExternalToEncryptable,
  type CofheInputArgs,
  type EncryptedInputsToInputs,
  type SignatureLayoutProblem,
  type SignatureSlotIndex,
} from './encryptedInputs';
import { extractArrayParameterType, isAbiFunction, tupleComponentsAreNamed, type Error as CompileError } from './utils';

/**
 * Stands for the proof in the args of `encryptCallArgs`, until the proof exists. It is not a hex string:
 * it can only be passed on, to the slot where the contract takes the proof.
 */
export class InputProof {
  // A private member makes the type nominal: no other object is an `InputProof`.
  private readonly standsFor = 'the proof of the encrypted inputs';
  toString(): string {
    return `[InputProof: ${this.standsFor}]`;
  }
}

// ─── Types ───────────────────────────────────────────────────────────────────

/**
 * The args of a function as the caller of `encryptCallArgs` returns them: a plain value for each
 * encrypted input, and the proof in the `bytes` parameter right after the encrypted inputs.
 *
 * The proof is required, not merely allowed: that position accepts the proof and nothing else, and
 * no other position accepts the proof. Another `bytes` parameter of the function takes a hex string.
 *
 * Any list when the error is at `functionName`: for a function `encryptCallArgs` cannot handle, and
 * for a name that is not in the ABI. The args are then not checked, so that error is the only one.
 * Any list, too, for an ABI typed as `Abi`, which the compiler cannot read.
 *
 * @example
 * // function add(uint256 a, externalEuint32 b, bytes proof)
 * type Args = CallArgsWithProof<typeof abi, 'add'>; // readonly [bigint, bigint | string, InputProof]
 */
export type CallArgsWithProof<abi extends Abi | readonly unknown[], functionName extends string> =
  ArgsAreChecked<abi, functionName> extends true
    ? ArgsOfEachOverload<abi, functionName, 'proof-required'>
    : readonly unknown[];

/**
 * The same list with the proof allowed in its parameter beside a hex string, not required there, and
 * allowed in every other `bytes` parameter too. It is what the compiler holds the args written inside
 * a call against while it works out what was written; `ProofPlacementProblem` then says whether the
 * proof is in its place, and what to do when it is in another `bytes`.
 */
export type CallArgsProofAllowed<abi extends Abi | readonly unknown[], functionName extends string> =
  ArgsAreChecked<abi, functionName> extends true
    ? ArgsOfEachOverload<abi, functionName, 'proof-allowed'>
    : readonly unknown[];

/** `false` when the args are left unchecked: see `CallArgsWithProof`. */
type ArgsAreChecked<abi extends Abi | readonly unknown[], functionName extends string> = Abi extends abi
  ? false
  : [ProofCallProblem<abi, functionName>] extends [never]
    ? IsOneName<functionName>
    : false;

type ArgsOfEachOverload<
  abi extends Abi | readonly unknown[],
  functionName extends string,
  proof extends 'proof-required' | 'proof-allowed',
  abiFunction extends AbiFunction = abi extends Abi ? ExtractAbiFunction<abi, functionName> : AbiFunction,
> = abiFunction extends unknown
  ? SignatureSlotIndex<abiFunction['inputs']> extends infer slot extends number
    ? EncryptedInputsToInputs<CofheInputArgs<abi, functionName>> extends infer plainArgs
      ? AsList<
          ProofAt<
            proof extends 'proof-allowed' ? ProofReadableInBytes<plainArgs, abiFunction['inputs']> : plainArgs,
            slot,
            proof
          >
        >
      : never
    : // An overload with another layout, or with nothing to encrypt, has no args here.
      never
  : never;

/** Tells the compiler the args are a list, which it cannot see through the types above. */
type AsList<args> = args extends readonly unknown[] ? args : readonly unknown[];

/**
 * The args with the proof at `slot`: in place of the hex string, or allowed beside it. `before`
 * counts the args already passed. A list too short to have that position, which is the args of
 * another overload, gives `never`.
 */
type ProofAt<
  args,
  slot extends number,
  proof extends 'proof-required' | 'proof-allowed',
  before extends readonly unknown[] = [],
> = args extends readonly [infer arg, ...infer restArgs]
  ? before['length'] extends slot
    ? readonly [proof extends 'proof-required' ? InputProof : arg | InputProof, ...restArgs]
    : ProofAt<restArgs, slot, proof, [...before, arg]> extends infer rest extends readonly unknown[]
      ? readonly [arg, ...rest]
      : never
  : never;

/**
 * The args with the proof allowed in every `bytes` parameter, beside a hex string. Only for reading
 * what was written: a proof in a `bytes` parameter other than the one right after the encrypted
 * inputs then reaches `ProofPlacementProblem`, which says what to do, where the compiler's own error
 * would only say that the proof is not a string.
 */
type ProofReadableInBytes<args, inputs extends readonly AbiParameter[]> = args extends readonly [
  infer arg,
  ...infer restArgs,
]
  ? inputs extends readonly [infer input, ...infer restInputs extends readonly AbiParameter[]]
    ? ProofReadableInBytes<restArgs, restInputs> extends infer rest extends readonly unknown[]
      ? readonly [input extends { type: 'bytes' } ? arg | InputProof : arg, ...rest]
      : args
    : args
  : args;

/**
 * The type to declare `args` with when it is written apart from the call. The compiler checks args
 * declared this way as fully as args written inside the call: the values, and that the proof is
 * in its place.
 *
 * @example
 * const args: ArgsFromProof<typeof abi, 'add'> = (proof) => [100n, 42n, proof];
 * await client.encryptCallArgs({ address, abi, functionName: 'add', args }).execute();
 */
export type ArgsFromProof<abi extends Abi | readonly unknown[], functionName extends string> = (
  proof: InputProof
) => CallArgsWithProof<abi, functionName>;

/**
 * What is wrong with where the proof is in args written inside a call, as a sentence for the compiler
 * to show, or `never`.
 *
 * Two sentences: one for a proof that is left out, and one for a proof in a `bytes` parameter that is
 * not the one right after the encrypted inputs. The second names `client.encryptInputs`, for a
 * contract that takes its signature in that other parameter.
 *
 * `never`, too, when the compiler could not work out what was written and fell back to the general
 * list: the mistake is then in a value, and the compiler reports that one itself.
 */
export type ProofPlacementProblem<
  abi extends Abi | readonly unknown[],
  functionName extends string,
  args extends readonly unknown[],
> = [args] extends [CallArgsWithProof<abi, functionName>]
  ? never
  : [CallArgsProofAllowed<abi, functionName>] extends [args]
    ? never
    : InputProof extends args[number]
      ? 'encryptCallArgs: the proof goes in one parameter only, the `bytes` right after the encrypted inputs. If the contract takes its signature in another parameter, use client.encryptInputs and pass the results the way the contract takes them.'
      : 'encryptCallArgs: the proof has to be in the args, in the `bytes` parameter right after the encrypted inputs: (proof) => [100n, proof]';

/**
 * Why `encryptCallArgs` cannot handle a function, whatever its args, as a sentence for the compiler to
 * show at the function's name, or `never` if it can. The reasons:
 *
 * - the function has no encrypted inputs;
 * - it has some, and its layout is not the expected one: see `SignatureLayoutProblem`.
 *
 * An overloaded name is handled when one of its overloads is. For an ABI the compiler cannot read,
 * one typed as `Abi` or as a list of unknowns, there is nothing to say until the call is made.
 */
// prettier-ignore
export type ProofCallProblem<
  abi extends Abi | readonly unknown[],
  functionName extends string,
  abiFunction extends AbiFunction = abi extends Abi ? ExtractAbiFunction<abi, functionName> : AbiFunction,
> = Abi extends abi ? never // An ABI that is not written out, typed as `Abi`: nothing to read until the call is made.
  : abi extends Abi
  ? (abiFunction extends unknown ? SignatureSlotIndex<abiFunction['inputs']> : never) extends infer slots
    ? [Extract<slots, number | 'unknown-until-runtime'>] extends [never]
      ? LayoutProblemSentence<functionName, WorstOf<Extract<slots, SignatureLayoutProblem>>>
      : never
    : never
  : never;

/** One problem for a name with several overloads: a layout problem before "nothing to encrypt". */
// prettier-ignore
type WorstOf<problems extends SignatureLayoutProblem> =
    'encrypted-inputs-not-adjacent' extends problems       ? 'encrypted-inputs-not-adjacent'
  : 'no-signature-after-encrypted-inputs' extends problems ? 'no-signature-after-encrypted-inputs'
  : 'not-bytes-after-encrypted-inputs' extends problems    ? 'not-bytes-after-encrypted-inputs'
  :                                                          'no-encrypted-inputs';

type LayoutProblemSentence<
  functionName extends string,
  problem extends SignatureLayoutProblem,
> = `encryptCallArgs: the function "${functionName}" ${(typeof PROBLEM_IN_WORDS)[problem]}. ${(typeof WHAT_TO_DO_INSTEAD)[problem]}`;

/** What is wrong with the function, for each `SignatureLayoutProblem`. Follows the function's name. */
const PROBLEM_IN_WORDS = {
  'no-encrypted-inputs': 'has no encrypted parameters in this ABI',
  'encrypted-inputs-not-adjacent': 'has another parameter between two of its encrypted inputs',
  'no-signature-after-encrypted-inputs': 'has no parameter after its encrypted inputs to take their proof',
  'not-bytes-after-encrypted-inputs':
    'has a parameter that is not `bytes` right after its encrypted inputs, where their proof goes',
} as const satisfies Record<SignatureLayoutProblem, string>;

const USE_ENCRYPT_INPUTS = 'Use client.encryptInputs and pass the results the way the contract takes them.';

/** What to do instead, for each `SignatureLayoutProblem`. */
const WHAT_TO_DO_INSTEAD = {
  'no-encrypted-inputs':
    "Call the contract directly. If the function does take encrypted inputs, pass the ABI from the compiler's output.",
  'encrypted-inputs-not-adjacent': USE_ENCRYPT_INPUTS,
  'no-signature-after-encrypted-inputs': USE_ENCRYPT_INPUTS,
  'not-bytes-after-encrypted-inputs': USE_ENCRYPT_INPUTS,
} as const satisfies Record<SignatureLayoutProblem, string>;

/**
 * `false` for a union of names. For a name that is not in the ABI the compiler falls back to every
 * name the ABI has, and there is then no one function to check the args against.
 */
export type IsOneName<name extends string, all extends string = name> = [name] extends [never]
  ? false
  : name extends unknown
    ? [all] extends [name]
      ? true
      : false
    : never;

// ─── Runtime ─────────────────────────────────────────────────────────────────

const refuse = (message: string, hint: string, context: Record<string, unknown>) =>
  new CofheError({ code: CofheErrorCode.InvalidArgument, message, hint, context });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** What to put in place of an encrypted input, and of the proof. */
type Visitor = {
  encrypted: (internalType: string, value: unknown) => unknown;
  proof: (param: AbiParameter) => unknown;
};

/** Rebuilds one arg, asking the visitor for each encrypted input and for the proof. */
function visitArg(param: AbiParameter, value: unknown, visitor: Visitor): unknown {
  if (value instanceof InputProof) return visitor.proof(param);

  const [typeHead, typeSize] = extractArrayParameterType(param.type);
  const [internalTypeHead] = extractArrayParameterType(param.internalType);
  const isArray = typeSize != null;

  if (internalTypeHead != null && internalTypeIsExternalInput(internalTypeHead)) {
    if (!isArray) return visitor.encrypted(internalTypeHead, value);
    if (!Array.isArray(value)) throw new Error(`Expected an array for ${param.name ?? param.type}`);
    return value.map((item) => visitor.encrypted(internalTypeHead, item));
  }

  if (typeHead === 'tuple' && 'components' in param) {
    const fields = param.components;
    const visitStruct = (struct: unknown): unknown => {
      if (tupleComponentsAreNamed(fields)) {
        if (!isRecord(struct)) throw new Error(`Expected an object for ${param.name ?? param.type}`);
        return Object.fromEntries(
          fields.flatMap((field) => (field.name ? [[field.name, visitArg(field, struct[field.name], visitor)]] : []))
        );
      }
      if (!Array.isArray(struct)) throw new Error(`Expected an array for ${param.name ?? param.type}`);
      return fields.map((field, index) => visitArg(field, struct[index], visitor));
    };
    if (!isArray) return visitStruct(value);
    if (!Array.isArray(value)) throw new Error(`Expected an array for ${param.name ?? param.type}`);
    return value.map(visitStruct);
  }

  return value;
}

/** The overload the args are for: the one with as many parameters, an encrypted one first. */
function pickFunction(abi: readonly unknown[], functionName: string, argCount: number): AbiFunction | undefined {
  const sameCount = abi.filter(
    (item): item is AbiFunction => isAbiFunction(item) && item.name === functionName && item.inputs.length === argCount
  );
  return sameCount.find((fn) => fn.inputs.some(paramHasExternalInput)) ?? sameCount[0];
}

/** A call as its caller wrote it, read against the ABI: what to encrypt, and how to finish the args. */
export type ReadCall = {
  /** The values to encrypt, in the order of the function's parameters. */
  items: EncryptableItem[];
  /** The args with each value replaced by its hash, and the proof placeholder by the proof. */
  place: (hashes: readonly `0x${string}`[], proof: `0x${string}`) => unknown[];
};

/**
 * Calls `args` with a placeholder for the proof and reads the result against the ABI. Throws when the
 * function has no encrypted inputs, when its layout is not the expected one, or when the placeholder
 * is not in the `bytes` parameter right after the encrypted inputs and nowhere else.
 */
export function readCallWithProof(
  abi: readonly unknown[],
  functionName: string,
  args: (proof: InputProof) => readonly unknown[]
): ReadCall {
  const written = args(new InputProof());
  const abiFunction = pickFunction(abi, functionName, written.length);
  if (abiFunction == null) {
    throw refuse(
      `encryptCallArgs: "${functionName}" does not take ${written.length} argument(s) in this ABI`,
      'Return one value for each parameter of the function, the proof included.',
      { functionName, argCount: written.length }
    );
  }
  const { inputs } = abiFunction;
  const encryptedParameters = inputs.flatMap((input, index) =>
    paramHasExternalInput(input) ? [input.name ? input.name : `#${index}`] : []
  );
  // No encrypted parameter in the ABI almost always means an ABI without `internalType`. Sending the
  // call as it is would put plain values where the contract expects encrypted ones, so stop here.
  if (encryptedParameters.length === 0) {
    throw refuse(
      `encryptCallArgs: the function "${functionName}" has no encrypted parameters in this ABI`,
      "Pass the JSON ABI from the compiler's output: its `internalType` fields (`externalEuint32`, ...) mark the encrypted parameters. An ABI written with `parseAbi` does not have them. For a function without encrypted inputs, call `writeContract` directly.",
      { functionName }
    );
  }

  // The proof goes in one parameter, the `bytes` right after the encrypted inputs. A function with
  // another layout has no such parameter, and no args could be right for it.
  const proofIndex = locateSignatureSlot(inputs);
  if (typeof proofIndex !== 'number') {
    throw refuse(
      `encryptCallArgs: the function "${functionName}" ${PROBLEM_IN_WORDS[proofIndex]}`,
      WHAT_TO_DO_INSTEAD[proofIndex],
      { functionName, reason: proofIndex, parameters: inputs.map((input) => input.internalType ?? input.type) }
    );
  }
  const proofParameter = inputs[proofIndex];
  const proofGoesIn = `"${proofParameter.name || `#${proofIndex}`}", the \`bytes\` parameter right after the encrypted inputs`;

  if (!(written[proofIndex] instanceof InputProof)) {
    // The proof in another parameter: the caller may be right about the contract, and then this
    // function is not one `encryptCallArgs` can serve.
    const writtenIn = written.findIndex((value) => value instanceof InputProof);
    const writtenInName = writtenIn === -1 ? undefined : inputs[writtenIn]?.name || `#${writtenIn}`;
    throw refuse(
      `encryptCallArgs: the proof is not in ${proofGoesIn} of "${functionName}"`,
      writtenInName == null
        ? 'Pass the proof on in that parameter: (proof) => [100n, proof].'
        : `It is in "${writtenInName}". encryptCallArgs puts the proof only in the \`bytes\` parameter right after the encrypted inputs. If the contract takes its signature in "${writtenInName}", use client.encryptInputs and pass the results the way the contract takes them.`,
      {
        functionName,
        parameter: proofParameter.name,
        ...(writtenInName == null ? {} : { proofWrittenIn: writtenInName }),
      }
    );
  }

  const items: EncryptableItem[] = [];
  inputs.forEach((input, index) => {
    if (index === proofIndex) return;
    visitArg(input, written[index], {
      encrypted: (internalType, value) => {
        if (internalTypeIsExternalInput(internalType))
          items.push(transformSingleExternalToEncryptable(internalType, value));
        return value;
      },
      // The proof a second time: as another argument, or inside a struct or an array.
      proof: () => {
        throw refuse(
          `encryptCallArgs: the proof is also in "${input.name || `#${index}`}" of "${functionName}"`,
          `Put the proof only in ${proofGoesIn}. One proof covers all the encrypted inputs of a call.`,
          { functionName, parameter: input.name }
        );
      },
    });
  });

  // The function takes encrypted inputs, and every one of them was passed empty: an empty array of
  // values, or an empty array of structs. There is nothing to prove, so there is no call to make.
  if (items.length === 0) {
    const named = encryptedParameters.map((name) => `\`${name}\``).join(', ');
    throw refuse(
      `encryptCallArgs: nothing to encrypt for "${functionName}": ${named} ${encryptedParameters.length === 1 ? 'is' : 'are'} empty`,
      'Pass at least one value to encrypt. If there is nothing to send, skip the call.',
      { functionName, emptyParameters: encryptedParameters }
    );
  }

  return {
    items,
    place: (hashes, proof) => {
      let next = 0;
      return inputs.map((input, index) =>
        visitArg(input, written[index], { encrypted: () => hashes[next++], proof: () => proof })
      );
    },
  };
}

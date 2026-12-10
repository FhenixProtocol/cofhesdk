// The args of `client.encryptCallArgs`: a function that takes the proof and returns every argument, with
// the proof where the contract takes it.
//
//   args: (proof) => [100n, 50n, proof, true]
//
// The caller says where the proof goes, so the SDK does not look for the slot. What it checks: the
// function has encrypted inputs, and the proof is placed once, in a `bytes` slot.
import type { Abi, AbiFunction, AbiParameter, ExtractAbiFunction } from 'abitype';
import { CofheError, CofheErrorCode } from '../core/error.js';
import type { EncryptableItem } from '../core/types.js';
import {
  internalTypeIsExternalInput,
  paramHasExternalInput,
  transformSingleExternalToEncryptable,
  type CofheInputArgs,
  type EncryptedInputsToInputs,
  type ParamsHaveExternalInput,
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
 * encrypted input, and the proof in one `bytes` parameter.
 *
 * The proof is required, not merely allowed: the `bytes` position accepts the proof and nothing else.
 * For a function with several `bytes` parameters the type is one list per candidate, with the proof
 * in that one and hex strings in the others, so the proof cannot be left out or written twice.
 * The proof has to be a parameter of its own; a `bytes` field of a struct does not take it.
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
 * The same list with the proof allowed in every `bytes` parameter, not required in one. It is what
 * the compiler holds the args written inside a call against while it works out what was written;
 * `ProofPlacementProblem` then says whether the proof is in them once.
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
  ? EncryptedInputsToInputs<CofheInputArgs<abi, functionName>> extends infer plainArgs
    ? AsList<
        proof extends 'proof-required'
          ? ProofInOneBytes<abiFunction['inputs'], plainArgs>
          : ProofInAnyBytes<abiFunction['inputs'], plainArgs>
      >
    : never
  : never;

/** Tells the compiler the args are a list, which it cannot see through the types above. */
type AsList<args> = args extends readonly unknown[] ? args : readonly unknown[];

/**
 * One list for each `bytes` parameter: the proof there, and the other args as they are.
 * `before` collects the args already passed, so that each list is the whole of them.
 */
type ProofInOneBytes<
  params extends readonly AbiParameter[],
  args,
  before extends readonly unknown[] = [],
> = params extends readonly [infer param extends AbiParameter, ...infer restParams extends readonly AbiParameter[]]
  ? args extends readonly [infer arg, ...infer restArgs]
    ?
        | (param['type'] extends 'bytes' ? readonly [...before, InputProof, ...restArgs] : never)
        | ProofInOneBytes<restParams, restArgs, [...before, arg]>
    : never
  : never;

/** The args, with the proof allowed in each `bytes` parameter beside a hex string. */
type ProofInAnyBytes<params extends readonly AbiParameter[], args> = params extends readonly [
  infer param extends AbiParameter,
  ...infer restParams extends readonly AbiParameter[],
]
  ? args extends readonly [infer arg, ...infer restArgs]
    ? readonly [param['type'] extends 'bytes' ? arg | InputProof : arg, ...ProofInAnyBytes<restParams, restArgs>]
    : args
  : args;

/**
 * The type to declare `args` with when it is written apart from the call. The compiler checks args
 * declared this way as fully as args written inside the call: the values, and that the proof is
 * there once.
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
    : 'encryptCallArgs: the proof has to be in the args exactly once, in a `bytes` parameter of its own: (proof) => [100n, proof]';

/**
 * Why `encryptCallArgs` cannot handle a function, whatever its args, as a sentence for the compiler to
 * show at the function's name, or `never` if it can. The reasons:
 *
 * - the function has no encrypted inputs;
 * - it has some, and no `bytes` parameter to take their proof.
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
  ? true extends (abiFunction extends unknown ? ParamsHaveExternalInput<abiFunction['inputs']> : never)
    ? true extends (abiFunction extends unknown ? TakesEncryptedInputsAndProof<abiFunction['inputs']> : never)
      ? never
      : `encryptCallArgs: the function "${functionName}" has no \`bytes\` parameter to take the proof of its encrypted inputs. Use client.encryptInputs and pass the results the way the contract takes them.`
    : `encryptCallArgs: the function "${functionName}" has no encrypted parameters in this ABI. Call the contract directly. If the function does take encrypted inputs, pass the ABI from the compiler's output.`
  : never;

type TakesEncryptedInputsAndProof<params extends readonly AbiParameter[]> =
  ParamsHaveExternalInput<params> extends true ? HasBytesParameter<params> : false;

/** Whether the proof has somewhere to go: a `bytes` parameter of its own. */
type HasBytesParameter<params extends readonly AbiParameter[]> = true extends {
  [index in keyof params]: params[index] extends { type: 'bytes' } ? true : false;
}[number]
  ? true
  : false;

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

/** Whether the proof has somewhere to go: a `bytes` parameter of its own. */
function hasBytesParameter(params: readonly AbiParameter[]): boolean {
  return params.some((param) => param.type === 'bytes');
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
 * function has no encrypted inputs, or when the placeholder is not in the result exactly once, in a
 * `bytes` slot.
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

  // Nowhere for the proof to go: no args could be right for this function.
  if (!hasBytesParameter(inputs)) {
    throw refuse(
      `encryptCallArgs: the function "${functionName}" has no \`bytes\` parameter to take the proof of its encrypted inputs`,
      'Use client.encryptInputs and pass the results the way the contract takes them.',
      { functionName }
    );
  }

  const items: EncryptableItem[] = [];
  const proofSlots: AbiParameter[] = [];
  inputs.forEach((input, index) => {
    // The proof is an argument of its own.
    if (written[index] instanceof InputProof) {
      proofSlots.push(input);
      return;
    }
    visitArg(input, written[index], {
      encrypted: (internalType, value) => {
        if (internalTypeIsExternalInput(internalType))
          items.push(transformSingleExternalToEncryptable(internalType, value));
        return value;
      },
      // Reached only inside a struct or an array, where the proof does not go.
      proof: () => {
        throw refuse(
          `encryptCallArgs: the proof is inside "${input.name ?? input.type}" of "${functionName}"`,
          'Put the proof in a `bytes` parameter of its own: (proof) => [100n, proof].',
          { functionName, parameter: input.name }
        );
      },
    });
  });

  if (proofSlots.length !== 1) {
    throw refuse(
      proofSlots.length === 0
        ? `encryptCallArgs: the proof is not in the args of "${functionName}"`
        : `encryptCallArgs: the proof is in the args of "${functionName}" ${proofSlots.length} times`,
      'Put the proof once, where the function takes it: (proof) => [100n, proof]. One proof covers all the encrypted inputs of a call.',
      { functionName, proofCount: proofSlots.length }
    );
  }
  const [slot] = proofSlots;
  if (slot.type !== 'bytes') {
    throw refuse(
      `encryptCallArgs: the proof is in "${slot.name ?? slot.type}" of "${functionName}", which is \`${slot.type}\`, not \`bytes\``,
      'Put the proof in the `bytes` parameter the contract verifies the inputs with.',
      { functionName, parameter: slot.name, type: slot.type }
    );
  }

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

import { readFileSync } from 'node:fs';
import { CofheErrorCode } from '../../core/error';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Abi, AbiParameter, ExtractAbiFunction, ExtractAbiFunctionNames } from 'abitype';
import {
  extractEncryptableValues,
  insertEncryptedValues,
  locateSignatureSlot,
  type CofheInputArgsPreTransform,
  type EncryptCallProblem,
  type SignatureLayoutProblem,
  type SignatureSlotIndex,
} from '../encryptedInputs';
import { isAbiFunction } from '../utils';
import {
  BrokenLayoutDetectableABI,
  BrokenLayoutUndetectableABI,
  ExpectedLayoutABI,
  HandWrittenABI,
  NoEncryptedInputsABI,
  TestABI,
} from './TestABI';

// One table per group of ABITest.sol. Each table is checked twice: against the type
// `SignatureSlotIndex` and against the runtime `locateSignatureSlot`. A table has to list every
// function of its group, so a function added to the contract fails here until it has a verdict.

/** What the type says about every function of an ABI. */
type TypeVerdicts<abi extends Abi> = {
  readonly [name in ExtractAbiFunctionNames<abi>]: SignatureSlotIndex<ExtractAbiFunction<abi, name>['inputs']>;
};

/** How many args a caller of `encryptCallArgs` writes for every function of an ABI. */
type CallerArgCounts<abi extends Abi> = {
  readonly [name in ExtractAbiFunctionNames<abi>]: CofheInputArgsPreTransform<abi, name> extends infer args extends
    readonly unknown[]
    ? args['length']
    : never;
};

/** The caller's args of every function of an ABI, as one union. */
type AnyCallerArgs<abi extends Abi> = {
  [name in ExtractAbiFunctionNames<abi>]: CofheInputArgsPreTransform<abi, name>;
}[ExtractAbiFunctionNames<abi>];

/** What the compiler says at `functionName` for every function of an ABI. `never` means nothing. */
type CompilerMessages<abi extends Abi> = {
  readonly [name in ExtractAbiFunctionNames<abi>]: EncryptCallProblem<abi, name>;
};

const GUIDE = 'node_modules/@cofhe/sdk/skills/cofhe-errors/SKILL.md#encryptcallargs-cannot-handle-a-function';

/** The compiler's message for a layout that is not the expected one: why, then what to do instead. */
type EncryptInputsInstead<
  name extends string,
  why extends string,
> = `encryptCallArgs cannot handle "${name}": ${why}. Use client.encryptInputs and place the results in the args yourself. Guide: ${typeof GUIDE}`;

/** The compiler's message for a function with no encrypted inputs. */
type PlainWriteInstead<name extends string> =
  `encryptCallArgs cannot handle "${name}": it has no encrypted inputs. Call the contract directly. If the function does take encrypted inputs, pass the ABI from the compiler's output. Guide: ${typeof GUIDE}`;

/** What the runtime says about every function of an ABI. */
function runtimeVerdicts(abi: Abi): Record<string, number | SignatureLayoutProblem> {
  return Object.fromEntries(abi.filter(isAbiFunction).map((fn) => [fn.name, locateSignatureSlot(fn.inputs)]));
}

function functionNames(abi: Abi): string[] {
  return abi.filter(isAbiFunction).map((fn) => fn.name);
}

const hash = (n: bigint): `0x${string}` => `0x${n.toString(16).padStart(64, '0')}`;
const SIGNATURE = '0xdeadbeef';

describe('ExpectedLayout: the signature is found', () => {
  // The index of the signature parameter.
  const expected = {
    fnEncryptedInput: 1,
    fnBlendedInputsIncludingEncryptedInput: 2,
    fnAllEncryptedInputs: 7,
    fnStructContainsEncryptedInput: 1,
    fnArrayContainsEncryptedInput: 1,
    fnTupleContainsEncryptedInput: 1,
    fnStructArrayContainsEncryptedInput: 1,
    fnStructArrayFixedContainsEncryptedInput: 1,
    fnProofNotLast: 2,
    fnTwoHashesProofThenExtra: 2,
    fnMixedStructThenExtra: 2,
    fnMixedFormsSideBySide: 3,
    fnNestedStructContainsEncryptedInput: 1,
    fnBytesBeforeEncryptedInput: 2,
    fnPlainStructBeforeEncryptedInput: 2,
    fnOverloaded: 1,
  } as const;

  it('by the type', () => {
    expectTypeOf<TypeVerdicts<typeof ExpectedLayoutABI>>().toEqualTypeOf<typeof expected>();
  });

  it('by the runtime, at the same index', () => {
    expect(runtimeVerdicts(ExpectedLayoutABI)).toEqual(expected);
  });

  it('the compiler has nothing to say at `functionName` for any of them', () => {
    expectTypeOf<
      CompilerMessages<typeof ExpectedLayoutABI>[keyof CompilerMessages<typeof ExpectedLayoutABI>]
    >().toBeNever();
  });

  it('the caller writes every arg but the signature', () => {
    expectTypeOf<CallerArgCounts<typeof ExpectedLayoutABI>>().toEqualTypeOf<{
      readonly fnEncryptedInput: 1;
      readonly fnBlendedInputsIncludingEncryptedInput: 2;
      readonly fnAllEncryptedInputs: 7;
      readonly fnStructContainsEncryptedInput: 1;
      readonly fnArrayContainsEncryptedInput: 1;
      readonly fnTupleContainsEncryptedInput: 1;
      readonly fnStructArrayContainsEncryptedInput: 1;
      readonly fnStructArrayFixedContainsEncryptedInput: 1;
      readonly fnProofNotLast: 3;
      readonly fnTwoHashesProofThenExtra: 3;
      readonly fnMixedStructThenExtra: 3;
      readonly fnMixedFormsSideBySide: 3;
      readonly fnNestedStructContainsEncryptedInput: 1;
      readonly fnBytesBeforeEncryptedInput: 2;
      readonly fnPlainStructBeforeEncryptedInput: 2;
      readonly fnOverloaded: 1;
    }>();
  });

  it('the hand-written entries with encrypted inputs are found too', () => {
    const expectedHandWritten = {
      fnUnnamedTupleContainsEncryptedInput: 1,
      fnMixedNameTupleArrayContainsEncryptedInput: 1,
      fnReturnUnnamedEncryptedTuple: 'no-encrypted-inputs',
      fnReturnMixedNameEncryptedTupleArray: 'no-encrypted-inputs',
    } as const;
    expectTypeOf<TypeVerdicts<typeof HandWrittenABI>>().toEqualTypeOf<typeof expectedHandWritten>();
    expect(runtimeVerdicts(HandWrittenABI)).toEqual(expectedHandWritten);
  });
});

describe('BrokenLayoutDetectable: rejected, with the reason', () => {
  const expected = {
    fnNonContiguousExternals: 'encrypted-inputs-not-adjacent',
    fnTwoRunsTwoProofs: 'encrypted-inputs-not-adjacent',
    fnMissingProofSlot: 'no-signature-after-encrypted-inputs',
    fnRunFollowedByNonBytes: 'not-bytes-after-encrypted-inputs',
    fnProofBeforeExternals: 'no-signature-after-encrypted-inputs',
    fnBytes32AfterEncryptedInput: 'not-bytes-after-encrypted-inputs',
    fnSignatureInsideStruct: 'no-signature-after-encrypted-inputs',
  } as const;

  it('by the type', () => {
    expectTypeOf<TypeVerdicts<typeof BrokenLayoutDetectableABI>>().toEqualTypeOf<typeof expected>();
  });

  it('by the runtime, for the same reason', () => {
    expect(runtimeVerdicts(BrokenLayoutDetectableABI)).toEqual(expected);
  });

  it('the compiler says why at `functionName`', () => {
    expectTypeOf<CompilerMessages<typeof BrokenLayoutDetectableABI>>().toEqualTypeOf<{
      readonly fnNonContiguousExternals: EncryptInputsInstead<
        'fnNonContiguousExternals',
        'another parameter sits between two of its encrypted inputs'
      >;
      readonly fnTwoRunsTwoProofs: EncryptInputsInstead<
        'fnTwoRunsTwoProofs',
        'another parameter sits between two of its encrypted inputs'
      >;
      readonly fnMissingProofSlot: EncryptInputsInstead<
        'fnMissingProofSlot',
        'no parameter follows its encrypted inputs to take the signature'
      >;
      readonly fnRunFollowedByNonBytes: EncryptInputsInstead<
        'fnRunFollowedByNonBytes',
        'the parameter after its encrypted inputs is not `bytes`, so it cannot take the signature'
      >;
      readonly fnProofBeforeExternals: EncryptInputsInstead<
        'fnProofBeforeExternals',
        'no parameter follows its encrypted inputs to take the signature'
      >;
      readonly fnBytes32AfterEncryptedInput: EncryptInputsInstead<
        'fnBytes32AfterEncryptedInput',
        'the parameter after its encrypted inputs is not `bytes`, so it cannot take the signature'
      >;
      readonly fnSignatureInsideStruct: EncryptInputsInstead<
        'fnSignatureInsideStruct',
        'no parameter follows its encrypted inputs to take the signature'
      >;
    }>();
  });

  it('no args are valid for any of them', () => {
    expectTypeOf<AnyCallerArgs<typeof BrokenLayoutDetectableABI>>().toBeNever();
  });

  it.each(functionNames(BrokenLayoutDetectableABI))(
    '%s throws when its args are extracted or inserted, and the error says to use encryptInputs',
    (name) => {
      // No args have the right type, so any args serve.
      const anyArgs: never[] = [];
      const refusal = expect.objectContaining({
        code: CofheErrorCode.InvalidArgument,
        shortMessage: expect.stringContaining(`encryptCallArgs cannot handle "${name}": `),
        hint: 'Use client.encryptInputs and place the results in the args yourself.',
        context: expect.objectContaining({
          functionName: name,
          reason: runtimeVerdicts(BrokenLayoutDetectableABI)[name],
        }),
      });
      expect(() => extractEncryptableValues<Abi, string>(BrokenLayoutDetectableABI, name, anyArgs)).toThrow(refusal);
      expect(() => insertEncryptedValues<Abi, string>(BrokenLayoutDetectableABI, name, anyArgs, [SIGNATURE])).toThrow(
        refusal
      );
    }
  );

  it('the guide the compiler names has that section', () => {
    const [file, anchor] = GUIDE.split('#');
    const guide = readFileSync(
      new URL(`../../${file.replace('node_modules/@cofhe/sdk/', '')}`, import.meta.url),
      'utf8'
    );
    const anchors = [...guide.matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) =>
      match[1]
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
    );
    expect(anchors).toContain(anchor);
  });
});

describe('⚠ WRONG BEHAVIOUR that neither the type check nor the runtime check can catch. Passing means it is still there', () => {
  // `fnTwoBytesAfterRun(a, bytes data, bytes inputProof)` does not have the expected layout: `data`
  // sits where the signature belongs. It should be rejected. But a signature is a plain `bytes` in
  // an ABI, so neither the type nor the runtime can tell `data` from a signature, and both accept
  // the function. The mistake surfaces only when the contract rejects the signature.
  //
  // These tests describe that wrong behaviour. They do not approve of it. A failure here means the
  // behaviour changed: look at why, and update the limit stated in the README.
  const expected = { fnTwoBytesAfterRun: 1 } as const;

  it('still wrong: for fnTwoBytesAfterRun(a, bytes data, bytes inputProof), the type takes `data` for the signature. The real one is `inputProof`', () => {
    expectTypeOf<TypeVerdicts<typeof BrokenLayoutUndetectableABI>>().toEqualTypeOf<typeof expected>();
  });

  it('still wrong: the compiler has nothing to say at `functionName`', () => {
    expectTypeOf<EncryptCallProblem<typeof BrokenLayoutUndetectableABI, 'fnTwoBytesAfterRun'>>().toBeNever();
  });

  it('still wrong: the runtime also takes `data` for the signature, not `inputProof`', () => {
    expect(runtimeVerdicts(BrokenLayoutUndetectableABI)).toEqual(expected);
  });

  it('still wrong: so the two are swapped in the call. The signature goes into `data`, and the value the caller wrote for `data` goes into `inputProof`', () => {
    const inserted = insertEncryptedValues(
      BrokenLayoutUndetectableABI,
      'fnTwoBytesAfterRun',
      [1n, '0xaa'],
      [hash(1n), SIGNATURE]
    );
    expect(inserted).toEqual([hash(1n), SIGNATURE, '0xaa']);
  });
});

describe('NoEncryptedInputs: nothing to encrypt', () => {
  const expected = {
    fnNoEncryptedInputs: 'no-encrypted-inputs',
    fnPlainStructArray: 'no-encrypted-inputs',
    fnEncryptedTypeNotAnInput: 'no-encrypted-inputs',
    fnOverloaded: 'no-encrypted-inputs',
  } as const;

  it('by the type', () => {
    expectTypeOf<TypeVerdicts<typeof NoEncryptedInputsABI>>().toEqualTypeOf<typeof expected>();
  });

  it('by the runtime', () => {
    expect(runtimeVerdicts(NoEncryptedInputsABI)).toEqual(expected);
  });

  it('the compiler says so at `functionName`', () => {
    expectTypeOf<CompilerMessages<typeof NoEncryptedInputsABI>>().toEqualTypeOf<{
      readonly fnNoEncryptedInputs: PlainWriteInstead<'fnNoEncryptedInputs'>;
      readonly fnPlainStructArray: PlainWriteInstead<'fnPlainStructArray'>;
      readonly fnEncryptedTypeNotAnInput: PlainWriteInstead<'fnEncryptedTypeNotAnInput'>;
      readonly fnOverloaded: PlainWriteInstead<'fnOverloaded'>;
    }>();
  });

  it('the caller writes every arg', () => {
    expectTypeOf<CallerArgCounts<typeof NoEncryptedInputsABI>>().toEqualTypeOf<{
      readonly fnNoEncryptedInputs: 1;
      readonly fnPlainStructArray: 1;
      readonly fnEncryptedTypeNotAnInput: 1;
      readonly fnOverloaded: 1;
    }>();
  });

  it.each(functionNames(NoEncryptedInputsABI))('%s has no values to extract', (name) => {
    const args = [[]];
    expect(extractEncryptableValues<Abi, string>(NoEncryptedInputsABI, name, args)).toEqual([]);
  });
});

describe('an overloaded name', () => {
  it('is handled when one of its overloads has the expected layout', () => {
    // In ABITest, fnOverloaded(externalEuint32 a, bytes inputProof) and fnOverloaded(uint256 value).
    expectTypeOf<EncryptCallProblem<typeof TestABI, 'fnOverloaded'>>().toBeNever();
  });
});

describe('parameters that are not a known list, as in an ABI typed `Abi`', () => {
  it('the type says the layout is unknown until runtime, and claims nothing else', () => {
    expectTypeOf<SignatureSlotIndex<readonly AbiParameter[]>>().toEqualTypeOf<'unknown-until-runtime'>();
  });

  it('the compiler has nothing to say at `functionName`', () => {
    expectTypeOf<EncryptCallProblem<Abi, string>>().toBeNever();
  });

  it('the caller may still write args: they are not `never`, and the runtime check decides', () => {
    expectTypeOf<CofheInputArgsPreTransform<Abi, string>>().not.toBeNever();
  });
});

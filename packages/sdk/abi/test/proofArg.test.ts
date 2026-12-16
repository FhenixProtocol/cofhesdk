// The args of `encryptCallArgs` as a function of the proof: `(proof) => [100n, proof]`. The proof has one
// place, the `bytes` parameter right after the encrypted inputs. Tried on the test contract, group by group.
import type { Abi, ExtractAbiFunctionNames } from 'abitype';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { CofheError, CofheErrorCode } from '../../core/error';
import {
  readCallWithProof,
  type CallArgsWithProof,
  type InputProof,
  type ProofCallProblem,
  type ReadCall,
} from '../proofArg';
import type { EncryptCallArgs } from '../../core/encrypt/encryptInputsBuilder';
import type { Error as CompileError } from '../utils';
import { TestABI } from './TestABI';

/** `client.encryptCallArgs` as it would be typed, as far as the args go. */
function encryptCallArgs<
  const abi extends Abi,
  name extends ExtractAbiFunctionNames<abi>,
  const args extends CallArgsWithProof<abi, name>,
>(call: {
  abi: abi;
  functionName: [ProofCallProblem<abi, name>] extends [never] ? name : name & CompileError<ProofCallProblem<abi, name>>;
  args: EncryptCallArgs<abi, name, args>['args'];
}): ReadCall {
  return readCallWithProof(call.abi, call.functionName, call.args);
}

const HASH_1 = '0x0000000000000000000000000000000000000000000000000000000000000001';
const HASH_2 = '0x0000000000000000000000000000000000000000000000000000000000000002';
const PROOF = '0xfeed';
const TO = '0x00000000000000000000000000000000000000aa';

describe('the expected layout', () => {
  it('a plain value, an encrypted input, then the proof', () => {
    // function fnBlendedInputsIncludingEncryptedInput(uint256 value, externalEuint32 inNumber, bytes inputProof)
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnBlendedInputsIncludingEncryptedInput',
      args: (proof) => [500n, 200n, proof],
    });
    expect(call.items).toHaveLength(1);
    expect(call.place([HASH_1], PROOF)).toEqual([500n, HASH_1, PROOF]);
  });

  it('a value, a struct and an array side by side', () => {
    // function fnMixedFormsSideBySide(externalEuint32 a, ContainsEncryptedInput s, externalEuint32[] xs, bytes inputProof)
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnMixedFormsSideBySide',
      args: (proof) => [1n, { value: 7n, encryptedInput: 2n }, [], proof],
    });
    expect(call.items).toHaveLength(2);
    expect(call.place([HASH_1, HASH_2], PROOF)).toEqual([HASH_1, { value: 7n, encryptedInput: HASH_2 }, [], PROOF]);
  });

  it('another `bytes` after the proof keeps its value', () => {
    // function fnProofNotLast(address to, externalEuint64 encryptedAmount, bytes inputProof, bytes data)
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnProofNotLast',
      args: (proof) => [TO, 1n, proof, '0x1234'],
    });
    expect(call.place([HASH_1], PROOF)).toEqual([TO, HASH_1, PROOF, '0x1234']);
  });

  it('another `bytes` before the encrypted input keeps its value', () => {
    // function fnBytesBeforeEncryptedInput(bytes data, externalEuint32 a, bytes inputProof)
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnBytesBeforeEncryptedInput',
      args: (proof) => ['0x1234', 1n, proof],
    });
    expect(call.place([HASH_1], PROOF)).toEqual(['0x1234', HASH_1, PROOF]);
  });

  it('an overloaded name: the args pick the encrypted overload', () => {
    // function fnOverloaded(externalEuint32 a, bytes inputProof) and function fnOverloaded(uint256 value)
    const call = encryptCallArgs({ abi: TestABI, functionName: 'fnOverloaded', args: (proof) => [5n, proof] });
    expect(call.place([HASH_1], PROOF)).toEqual([HASH_1, PROOF]);
  });
});

const refusal = (message: RegExp) =>
  expect.objectContaining({ code: CofheErrorCode.InvalidArgument, shortMessage: expect.stringMatching(message) });

describe('another layout: refused at `functionName`, and when the call is made', () => {
  it('another parameter between two encrypted inputs', () => {
    // function fnNonContiguousExternals(externalEuint32 a, address to, externalEuint32 b, bytes signature)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error `to` sits between the two encrypted inputs
        functionName: 'fnNonContiguousExternals',
        args: (proof) => [1n, TO, 2n, proof],
      })
    ).toThrow(refusal(/has another parameter between two of its encrypted inputs/));
  });

  it('two proofs: the first sits between the two encrypted inputs', () => {
    // function fnTwoRunsTwoProofs(externalEuint32 a, bytes proofA, externalEuint32 b, bytes proofB)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error `proofA` sits between the two encrypted inputs
        functionName: 'fnTwoRunsTwoProofs',
        args: (proof) => [1n, proof, 2n, proof],
      })
    ).toThrow(refusal(/has another parameter between two of its encrypted inputs/));
  });

  it('the `bytes` before the encrypted input', () => {
    // function fnProofBeforeExternals(bytes inputProof, externalEuint32 a)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error nothing comes after the encrypted input
        functionName: 'fnProofBeforeExternals',
        args: (proof) => [proof, 1n],
      })
    ).toThrow(refusal(/has no parameter after its encrypted inputs to take their proof/));
  });

  it('nothing after the encrypted input', () => {
    // function fnMissingProofSlot(externalEuint32 amount)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error nothing comes after the encrypted input
        functionName: 'fnMissingProofSlot',
        args: () => [1n],
      })
    ).toThrow(refusal(/has no parameter after its encrypted inputs to take their proof/));
  });

  it('a `bytes32` after the encrypted input', () => {
    // function fnBytes32AfterEncryptedInput(externalEuint32 a, bytes32 salt)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error a bytes32 is not a `bytes`
        functionName: 'fnBytes32AfterEncryptedInput',
        args: (proof) => [1n, proof],
      })
    ).toThrow(refusal(/has a parameter that is not `bytes` right after its encrypted inputs/));
  });

  it('the only `bytes` a field of a struct', () => {
    // struct SignatureInside { externalEuint32 a; bytes signature; }
    // function fnSignatureInsideStruct(SignatureInside bundle)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error nothing comes after the struct
        functionName: 'fnSignatureInsideStruct',
        args: (proof) => [{ a: 1n, signature: proof }],
      })
    ).toThrow(refusal(/has no parameter after its encrypted inputs to take their proof/));
  });

  it('nothing to encrypt', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error it has no encrypted inputs
        functionName: 'fnNoEncryptedInputs',
        args: () => [5],
      })
    ).toThrow(refusal(/has no encrypted parameters in this ABI/));
  });
});

describe('the expected layout, and the proof not in its place', () => {
  // function fnProofNotLast(address to, externalEuint64 encryptedAmount, bytes inputProof, bytes data)
  it('the proof left out', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnProofNotLast',
        // @ts-expect-error the proof is not in the args
        args: () => [TO, 1n, '0x1234', '0x5678'],
      })
    ).toThrow(
      refusal(
        /the proof is not in "inputProof", the `bytes` parameter right after the encrypted inputs of "fnProofNotLast"/
      )
    );
  });

  it('the proof in the other `bytes`', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnProofNotLast',
        // @ts-expect-error `data` takes a hex string, and `inputProof` the proof
        args: (proof) => [TO, 1n, '0x1234', proof],
      })
    ).toThrow(refusal(/the proof is not in "inputProof"/));
  });

  it('the proof in the other `bytes`: the hint names that parameter and `client.encryptInputs`', () => {
    try {
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnProofNotLast',
        // @ts-expect-error `data` takes a hex string, and `inputProof` the proof
        args: (proof) => [TO, 1n, '0x1234', proof],
      });
      expect.unreachable('the call is refused');
    } catch (error) {
      expect(error).toBeInstanceOf(CofheError);
      if (!(error instanceof CofheError)) return;
      expect(error.hint).toContain('It is in "data".');
      expect(error.hint).toContain('use client.encryptInputs');
      expect(error.context).toMatchObject({ parameter: 'inputProof', proofWrittenIn: 'data' });
    }
  });

  it('the proof left out: the hint does not send the caller to `client.encryptInputs`', () => {
    try {
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnProofNotLast',
        // @ts-expect-error the proof is not in the args
        args: () => [TO, 1n, '0x1234', '0x5678'],
      });
      expect.unreachable('the call is refused');
    } catch (error) {
      expect(error).toBeInstanceOf(CofheError);
      if (!(error instanceof CofheError)) return;
      expect(error.hint).toBe('Pass the proof on in that parameter: (proof) => [100n, proof].');
    }
  });

  it('the proof twice', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnProofNotLast',
        // @ts-expect-error `data` takes a hex string
        args: (proof) => [TO, 1n, proof, proof],
      })
    ).toThrow(refusal(/the proof is also in "data" of "fnProofNotLast"/));
  });

  it('the proof in place of an encrypted input', () => {
    // function fnAllEncryptedInputs has several; one is enough here
    // function fnBlendedInputsIncludingEncryptedInput(uint256 value, externalEuint32 inNumber, bytes inputProof)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnBlendedInputsIncludingEncryptedInput',
        // @ts-expect-error `inNumber` is an encrypted input: it does not take the proof
        args: (proof) => [500n, proof, proof],
      })
    ).toThrow(refusal(/the proof is also in "inNumber"/));
  });

  it('the proof inside a struct', () => {
    // struct ContainsEncryptedInput { uint256 value; externalEuint32 encryptedInput; }
    // function fnStructContainsEncryptedInput(ContainsEncryptedInput containsEncryptedInput, bytes inputProof)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnStructContainsEncryptedInput',
        // @ts-expect-error a field of the struct does not take the proof
        args: (proof) => [{ value: 1n, encryptedInput: proof }, proof],
      })
    ).toThrow(refusal(/the proof is also in "containsEncryptedInput"/));
  });

  it('a plain value of the wrong type', () => {
    encryptCallArgs({
      abi: TestABI,
      functionName: 'fnEncryptedInput',
      // @ts-expect-error an externalEuint32 takes a bigint or a string, not a boolean
      args: (proof) => [true, proof],
    });
  });

  it('the proof used as a string: the placeholder is not one', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnEncryptedInput',
        // @ts-expect-error the placeholder is not a hex string
        args: (proof) => [1n, proof.slice(2)],
      })
    ).toThrow(TypeError);
  });
});

describe('⚠ another layout that the ABI does not show: two `bytes` after the encrypted input', () => {
  // function fnTwoBytesAfterRun(externalEuint32 a, bytes data, bytes inputProof)
  it('the proof goes in the first `bytes`, which the contract uses as data. It compiles and runs', () => {
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnTwoBytesAfterRun',
      args: (proof) => [1n, proof, '0x1234'],
    });
    expect(call.place([HASH_1], PROOF)).toEqual([HASH_1, PROOF, '0x1234']);
  });

  it('the proof in the parameter the contract verifies with is refused', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnTwoBytesAfterRun',
        // @ts-expect-error the layout says the proof is the first `bytes`
        args: (proof) => [1n, '0x1234', proof],
      })
    ).toThrow(refusal(/the proof is not in "data"/));
  });
});

describe('a function that needs `client.encryptInputs` is told so when the call is made', () => {
  // Encrypted inputs, and not in the expected layout: no args could be right.
  it.each([
    ['fnNonContiguousExternals', () => [1n, TO, 2n, PROOF]],
    ['fnTwoRunsTwoProofs', () => [1n, PROOF, 2n, PROOF]],
    ['fnMissingProofSlot', () => [1n]],
    ['fnRunFollowedByNonBytes', () => [1n, 2n]],
    ['fnProofBeforeExternals', () => [PROOF, 1n]],
    ['fnBytes32AfterEncryptedInput', () => [1n, HASH_1]],
    ['fnSignatureInsideStruct', () => [{ a: 1n, signature: PROOF }]],
  ])('%s', (functionName, args) => {
    expect(() => readCallWithProof(TestABI, functionName, args)).toThrow(
      expect.objectContaining({
        code: CofheErrorCode.InvalidArgument,
        hint: expect.stringContaining('Use client.encryptInputs'),
      })
    );
  });

  // Nothing to encrypt: `client.encryptInputs` would not help, and the error does not name it.
  it.each([
    ['fnNoEncryptedInputs', () => [5]],
    ['fnPlainStructArray', () => [[]]],
    ['fnEncryptedTypeNotAnInput', () => [HASH_1]],
  ])('not %s', (functionName, args) => {
    expect(() => readCallWithProof(TestABI, functionName, args)).toThrow(
      expect.objectContaining({
        code: CofheErrorCode.InvalidArgument,
        hint: expect.not.stringContaining('client.encryptInputs'),
      })
    );
  });
});

describe('the args type', () => {
  it('requires the proof in the `bytes` right after the encrypted inputs', () => {
    // function fnEncryptedInput(externalEuint32 inNumber, bytes inputProof)
    expectTypeOf<CallArgsWithProof<typeof TestABI, 'fnEncryptedInput'>>().toEqualTypeOf<
      readonly [string | bigint, InputProof]
    >();
  });

  it('is one list where the function has several `bytes`: the others take a hex string', () => {
    // function fnProofNotLast(address to, externalEuint64 encryptedAmount, bytes inputProof, bytes data)
    expectTypeOf<CallArgsWithProof<typeof TestABI, 'fnProofNotLast'>>().toEqualTypeOf<
      readonly [string, string | bigint, InputProof, string]
    >();
  });
});

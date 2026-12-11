// The args of `encryptCallArgs` as a function of the proof: `(proof) => [100n, proof]`. Tried on the same
// test contract as the layout rule of the older helpers, to show which functions it serves.
import type { Abi, ExtractAbiFunctionNames } from 'abitype';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { CofheErrorCode } from '../../core/error';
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

describe('functions the layout rule already handled', () => {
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

  it('an overloaded name: the args pick the encrypted overload', () => {
    // function fnOverloaded(externalEuint32 a, bytes inputProof) and function fnOverloaded(uint256 value)
    const call = encryptCallArgs({ abi: TestABI, functionName: 'fnOverloaded', args: (proof) => [5n, proof] });
    expect(call.place([HASH_1], PROOF)).toEqual([HASH_1, PROOF]);
  });
});

describe('functions the layout rule refused, and this form serves', () => {
  it('another parameter between two encrypted inputs', () => {
    // function fnNonContiguousExternals(externalEuint32 a, address to, externalEuint32 b, bytes signature)
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnNonContiguousExternals',
      args: (proof) => [1n, TO, 2n, proof],
    });
    expect(call.place([HASH_1, HASH_2], PROOF)).toEqual([HASH_1, TO, HASH_2, PROOF]);
  });

  it('the proof before the encrypted input', () => {
    // function fnProofBeforeExternals(bytes inputProof, externalEuint32 a)
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnProofBeforeExternals',
      args: (proof) => [proof, 1n],
    });
    expect(call.place([HASH_1], PROOF)).toEqual([PROOF, HASH_1]);
  });
});

describe('the proof is an argument of its own', () => {
  it('a function whose only `bytes` is a field of a struct is refused, at `functionName`', () => {
    // struct SignatureInside { externalEuint32 a; bytes signature; }
    // function fnSignatureInsideStruct(SignatureInside bundle)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error it has no `bytes` parameter of its own to take the proof
        functionName: 'fnSignatureInsideStruct',
        args: (proof) => [{ a: 1n, signature: proof }],
      })
    ).toThrow(
      expect.objectContaining({
        code: CofheErrorCode.InvalidArgument,
        shortMessage: expect.stringMatching(/has no `bytes` parameter to take the proof/),
      })
    );
  });
});

describe('the function no check could catch: two `bytes` after the encrypted input', () => {
  // function fnTwoBytesAfterRun(externalEuint32 a, bytes data, bytes inputProof)
  it('the proof goes where the caller put it, and `data` keeps its value', () => {
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnTwoBytesAfterRun',
      args: (proof) => [1n, '0x1234', proof],
    });
    expect(call.place([HASH_1], PROOF)).toEqual([HASH_1, '0x1234', PROOF]);
  });

  it('⚠ still possible: the caller puts the proof in `data`. It compiles and runs', () => {
    const call = encryptCallArgs({
      abi: TestABI,
      functionName: 'fnTwoBytesAfterRun',
      args: (proof) => [1n, proof, '0x1234'],
    });
    expect(call.place([HASH_1], PROOF)).toEqual([HASH_1, PROOF, '0x1234']);
  });
});

describe('what is still refused', () => {
  const refusal = (message: RegExp) =>
    expect.objectContaining({ code: CofheErrorCode.InvalidArgument, shortMessage: expect.stringMatching(message) });

  it('a function with no encrypted inputs, at `functionName`', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error it has no encrypted inputs
        functionName: 'fnNoEncryptedInputs',
        args: () => [5],
      })
    ).toThrow(refusal(/has no encrypted parameters in this ABI/));
  });

  it('the proof left out', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnTwoBytesAfterRun',
        // @ts-expect-error the proof is not in the args
        args: () => [1n, '0x1234', '0x5678'],
      })
    ).toThrow(refusal(/the proof is not in the args/));
  });

  it('the proof placed twice, which is what a function with two proofs would need', () => {
    // function fnTwoRunsTwoProofs(externalEuint32 a, bytes proofA, externalEuint32 b, bytes proofB)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnTwoRunsTwoProofs',
        // @ts-expect-error the proof is in the args more than once
        args: (proof) => [1n, proof, 2n, proof],
      })
    ).toThrow(refusal(/the proof is in the args of "fnTwoRunsTwoProofs" 2 times/));
  });

  it('the proof in a parameter that is not `bytes`', () => {
    // function fnProofBeforeExternals(bytes inputProof, externalEuint32 a)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnProofBeforeExternals',
        // @ts-expect-error `a` is an encrypted input: it does not take the proof
        args: (proof) => ['0x', proof],
      })
    ).toThrow(refusal(/which is `bytes32`, not `bytes`/));
  });

  it('a function with no `bytes` parameter for the proof, at `functionName`', () => {
    // function fnMissingProofSlot(externalEuint32 amount)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error it has nowhere to put the proof
        functionName: 'fnMissingProofSlot',
        args: () => [1n],
      })
    ).toThrow(refusal(/has no `bytes` parameter to take the proof/));

    // function fnBytes32AfterEncryptedInput(externalEuint32 a, bytes32 salt)
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        // @ts-expect-error a bytes32 is not a `bytes`: it has nowhere to put the proof
        functionName: 'fnBytes32AfterEncryptedInput',
        args: (proof) => [1n, proof],
      })
    ).toThrow(refusal(/has no `bytes` parameter to take the proof/));
  });

  it('a plain value of the wrong type', () => {
    encryptCallArgs({
      abi: TestABI,
      functionName: 'fnProofBeforeExternals',
      // @ts-expect-error an externalEuint32 takes a bigint or a string, not a boolean
      args: (proof) => [proof, true],
    });
  });

  it('the proof used as a string: the placeholder is not one', () => {
    expect(() =>
      encryptCallArgs({
        abi: TestABI,
        functionName: 'fnTwoBytesAfterRun',
        // @ts-expect-error the placeholder is not a hex string
        args: (proof) => [1n, '0x1234', proof.slice(2)],
      })
    ).toThrow(TypeError);
  });
});

describe('a function that needs `client.encryptInputs` is told so when the call is made', () => {
  // Encrypted inputs, and no `bytes` parameter of its own for their proof: no args could be right.
  it.each([
    ['fnMissingProofSlot', () => [1n]],
    ['fnRunFollowedByNonBytes', () => [1n, 2n]],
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
  it('requires the proof where the function has one `bytes` parameter', () => {
    // function fnEncryptedInput(externalEuint32 inNumber, bytes inputProof)
    expectTypeOf<CallArgsWithProof<typeof TestABI, 'fnEncryptedInput'>>().toEqualTypeOf<
      readonly [string | bigint, InputProof]
    >();
  });

  it('is one list per `bytes` parameter where the function has several', () => {
    // function fnTwoBytesAfterRun(externalEuint32 a, bytes data, bytes inputProof)
    expectTypeOf<CallArgsWithProof<typeof TestABI, 'fnTwoBytesAfterRun'>>().toEqualTypeOf<
      readonly [string | bigint, InputProof, string] | readonly [string | bigint, string, InputProof]
    >();
  });
});

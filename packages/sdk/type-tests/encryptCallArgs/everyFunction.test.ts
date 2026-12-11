import type { Abi, ExtractAbiFunctionNames } from 'abitype';
import type { ProofCallProblem } from '../../abi/proofArg.js';
import type {
  BrokenLayoutDetectableABI,
  BrokenLayoutUndetectableABI,
  ExpectedLayoutABI,
  NoEncryptedInputsABI,
} from '../../abi/test/TestABI.js';
import type { Assert, Equals } from './setup.js';

// ─── Every function of the test contract, and what the caller is told about it ───
//
// One table for each group of `ABITest.sol`. A table lists every function of its group, so a function
// added to the contract fails this file until it has a row.
//
//   'handled'                     no error at `functionName`
//   'use client.encryptInputs'    an error at `functionName` that says so in these words
//   'call the contract directly'  an error at `functionName` that says so in these words

// prettier-ignore
export type ToldAbout<abi extends Abi, functionName extends string, problem = ProofCallProblem<abi, functionName>> =
    [problem] extends [never]                                        ? 'handled'
  : problem extends `${string} Use client.encryptInputs ${string}`   ? 'use client.encryptInputs'
  : problem extends `${string} Call the contract directly. ${string}` ? 'call the contract directly'
  :                                                                    'an error that names no way out';

type ToldAboutEach<abi extends Abi> = {
  [functionName in ExtractAbiFunctionNames<abi, 'nonpayable' | 'payable'>]: ToldAbout<abi, functionName>;
};

// The layout the older helpers expect. All handled.
type _ExpectedLayout = Assert<
  Equals<
    ToldAboutEach<typeof ExpectedLayoutABI>,
    {
      fnEncryptedInput: 'handled';
      fnBlendedInputsIncludingEncryptedInput: 'handled';
      fnAllEncryptedInputs: 'handled';
      fnStructContainsEncryptedInput: 'handled';
      fnArrayContainsEncryptedInput: 'handled';
      fnTupleContainsEncryptedInput: 'handled';
      fnStructArrayContainsEncryptedInput: 'handled';
      fnStructArrayFixedContainsEncryptedInput: 'handled';
      fnProofNotLast: 'handled';
      fnTwoHashesProofThenExtra: 'handled';
      fnMixedStructThenExtra: 'handled';
      fnMixedFormsSideBySide: 'handled';
      fnNestedStructContainsEncryptedInput: 'handled';
      fnBytesBeforeEncryptedInput: 'handled';
      fnPlainStructBeforeEncryptedInput: 'handled';
      fnOverloaded: 'handled';
    }
  >
>;

// Another layout, in a way the ABI shows. The function decides: with a `bytes` parameter of its own
// the caller can place the proof, and without one the caller is sent to `client.encryptInputs`.
type _BrokenLayoutDetectable = Assert<
  Equals<
    ToldAboutEach<typeof BrokenLayoutDetectableABI>,
    {
      // function fnNonContiguousExternals(externalEuint32 a, address to, externalEuint32 b, bytes signature)
      fnNonContiguousExternals: 'handled';
      // function fnProofBeforeExternals(bytes inputProof, externalEuint32 a)
      fnProofBeforeExternals: 'handled';
      // ⚠ function fnTwoRunsTwoProofs(externalEuint32 a, bytes proofA, externalEuint32 b, bytes proofB)
      // It needs two proofs, which `encryptCallArgs` cannot give. The ABI does not show that the second
      // `bytes` is a proof and not ordinary data, so the function is not refused: see `notChecked.test.ts`.
      fnTwoRunsTwoProofs: 'handled';
      // function fnMissingProofSlot(externalEuint32 amount)
      fnMissingProofSlot: 'use client.encryptInputs';
      // function fnRunFollowedByNonBytes(externalEuint32 a, uint256 value)
      fnRunFollowedByNonBytes: 'use client.encryptInputs';
      // function fnBytes32AfterEncryptedInput(externalEuint32 a, bytes32 salt)
      fnBytes32AfterEncryptedInput: 'use client.encryptInputs';
      // function fnSignatureInsideStruct(SignatureInside bundle), the `bytes` being a field of the struct
      fnSignatureInsideStruct: 'use client.encryptInputs';
    }
  >
>;

// Another layout, in a way the ABI does not show. Handled: the caller says which `bytes` is the proof.
type _BrokenLayoutUndetectable = Assert<
  Equals<ToldAboutEach<typeof BrokenLayoutUndetectableABI>, { fnTwoBytesAfterRun: 'handled' }>
>;

// Nothing for a client to encrypt.
type _NoEncryptedInputs = Assert<
  Equals<
    ToldAboutEach<typeof NoEncryptedInputsABI>,
    {
      fnNoEncryptedInputs: 'call the contract directly';
      fnPlainStructArray: 'call the contract directly';
      // function fnEncryptedTypeNotAnInput(euint32 value): a value the contract holds, not an input
      fnEncryptedTypeNotAnInput: 'call the contract directly';
      // On its own this is the plain overload, function fnOverloaded(uint256 value)
      fnOverloaded: 'call the contract directly';
    }
  >
>;

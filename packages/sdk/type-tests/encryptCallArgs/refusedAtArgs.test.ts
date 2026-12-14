import type { InputProof, ProofPlacementProblem } from '../../abi/proofArg.js';
import { abi, address, client, to, type Assert, type Equals } from './setup.js';

// ─── Refused at `args`: the proof ───
//
// The function is one `encryptCallArgs` handles, so there is no error at `functionName`.

// The sentence for a proof that is left out.
type ProofInPlaceSentence =
  'encryptCallArgs: the proof has to be in the args, in the `bytes` parameter right after the encrypted inputs: (proof) => [100n, proof]';
type _ProofLeftOut = Assert<
  Equals<ProofPlacementProblem<typeof abi, 'fnEncryptedInput', readonly [5n, '0x']>, ProofInPlaceSentence>
>;
type _ProofOnce = Assert<
  Equals<ProofPlacementProblem<typeof abi, 'fnEncryptedInput', readonly [5n, InputProof]>, never>
>;

// function fnEncryptedInput(externalEuint32 inNumber, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnEncryptedInput',
  // @ts-expect-error the proof is left out: a hex string is in its place
  args: () => [5n, '0x'],
});

// The proof in any other parameter, `bytes` or not: the compiler's own error, at the value.
// function fnProofNotLast(address to, externalEuint64 encryptedAmount, bytes inputProof, bytes data)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnProofNotLast',
  // @ts-expect-error the proof is in `data` too: only the `bytes` right after the encrypted input takes it
  args: (proof) => [to, 5n, proof, proof],
});
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnProofNotLast',
  // @ts-expect-error the proof is in `data`, and a hex string is where the proof goes
  args: (proof) => [to, 5n, '0x1234', proof],
});
// function fnBytesBeforeEncryptedInput(bytes data, externalEuint32 a, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnBytesBeforeEncryptedInput',
  // @ts-expect-error the proof is in the `bytes` before the encrypted input
  args: (proof) => [proof, 5n, '0x1234'],
});
// function fnEncryptedInput(externalEuint32 inNumber, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnEncryptedInput',
  // @ts-expect-error the proof cannot stand for an encrypted input
  args: (proof) => [proof, proof],
});
// function fnBlendedInputsIncludingEncryptedInput(uint256 value, externalEuint32 inNumber, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnBlendedInputsIncludingEncryptedInput',
  // @ts-expect-error the proof cannot stand for a uint256
  args: (proof) => [proof, 5n, proof],
});

// ─── Refused at `args`: the values ───
//
// The compiler's own errors.

// function fnEncryptedInput(externalEuint32 inNumber, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnEncryptedInput',
  // @ts-expect-error a uint32 input takes a bigint or a string, not a boolean
  args: (proof) => [true, proof],
});
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnEncryptedInput',
  // @ts-expect-error too few: the function takes two arguments
  args: () => [5n],
});
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnEncryptedInput',
  // @ts-expect-error too many: the function takes two arguments
  args: (proof) => [5n, proof, 1n],
});

// A wrong value inside a struct.
// struct ContainsEncryptedInput { uint256 value; externalEuint32 encryptedInput; }
// function fnStructContainsEncryptedInput(ContainsEncryptedInput containsEncryptedInput, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnStructContainsEncryptedInput',
  // @ts-expect-error `encryptedInput` takes a bigint or a string, not a boolean
  args: (proof) => [{ value: 1n, encryptedInput: true }, proof],
});

// A plain parameter keeps its own type.
// function fnBlendedInputsIncludingEncryptedInput(uint256 value, externalEuint32 inNumber, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnBlendedInputsIncludingEncryptedInput',
  // @ts-expect-error a uint256 takes a bigint, not a string
  args: (proof) => ['1', 5n, proof],
});

// An overloaded name: the args have to suit one of the overloads.
// function fnOverloaded(externalEuint32 a, bytes inputProof) and function fnOverloaded(uint256 value)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnOverloaded',
  // @ts-expect-error neither overload takes a boolean
  args: (proof) => [true, proof],
});

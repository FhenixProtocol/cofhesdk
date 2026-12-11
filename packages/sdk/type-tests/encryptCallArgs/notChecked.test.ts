import type { Abi } from 'abitype';
import type { ExternalUint32Hash } from '../../core/types.js';
import { abi, address, client, type Assert, type Equals, type Hex } from './setup.js';

// ─── Not checked by the compiler: left to the call, or to the contract ───
//
// Each of these compiles. They are here so that a change to any of them is noticed.

// An ABI typed as `Abi`, not written out `as const`: every check happens when the call is made.
declare const abiNotWrittenOut: Abi;
client.encryptCallArgs({ address, abi: abiNotWrittenOut, functionName: 'add', args: (proof) => [5n, proof] });
client.encryptCallArgs({ address, abi: abiNotWrittenOut, functionName: 'add', args: () => [] });

// A name that is one of several: there is no one function to hold the args against.
declare const eitherName: 'fnEncryptedInput' | 'fnBlendedInputsIncludingEncryptedInput';
client.encryptCallArgs({ address, abi, functionName: eitherName, args: (proof) => [5n, proof] });

// ⚠ Two `bytes` parameters, and the proof in the one the contract does not verify with. Both take
// `bytes`, so only the contract can tell.
// function fnTwoBytesAfterRun(externalEuint32 a, bytes data, bytes inputProof)
client.encryptCallArgs({ address, abi, functionName: 'fnTwoBytesAfterRun', args: (proof) => [5n, proof, '0x1234'] });

// ⚠ A function that takes two proofs. One proof covers every encrypted input of the call, so whichever
// `bytes` gets it, the other is left with a hex string the contract cannot verify with. The right call
// is `client.encryptInputs`, once for each group of inputs, and nothing in the ABI lets us say so.
// function fnTwoRunsTwoProofs(externalEuint32 a, bytes proofA, externalEuint32 b, bytes proofB)
client.encryptCallArgs({ address, abi, functionName: 'fnTwoRunsTwoProofs', args: (proof) => [1n, proof, 2n, '0x'] });

// ⚠ An overloaded name resolves to the args of every overload, not of the one that was called.
// function fnOverloaded(externalEuint32 a, bytes inputProof) and function fnOverloaded(uint256 value)
const overloaded = client
  .encryptCallArgs({ address, abi, functionName: 'fnOverloaded', args: (proof) => [5n, proof] })
  .execute();
type _Overloaded = Assert<Equals<Awaited<typeof overloaded>, readonly [ExternalUint32Hash, Hex] | readonly [bigint]>>;

// Every encrypted input passed empty: refused when the call is made, with `INVALID_ARGUMENT`.
// function fnArrayContainsEncryptedInput(externalEuint32[] inEuint32Array, bytes inputProof)
client.encryptCallArgs({ address, abi, functionName: 'fnArrayContainsEncryptedInput', args: (proof) => [[], proof] });

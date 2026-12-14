import type { ArgsFromProof } from '../../core/index.js';
import type { ExternalUint32Hash } from '../../core/types.js';
import { abi, address, client, to, type Assert, type Equals, type Hex } from './setup.js';

// ─── Args written apart from the call, with `ArgsFromProof` ───
//
// Checked as fully as args written inside the call, at the line that declares them.

// function fnEncryptedInput(externalEuint32 inNumber, bytes inputProof)
const declaredArgs: ArgsFromProof<typeof abi, 'fnEncryptedInput'> = (proof) => [5n, proof];
const fromDeclaredArgs = client
  .encryptCallArgs({ address, abi, functionName: 'fnEncryptedInput', args: declaredArgs })
  .execute();
type _FromDeclaredArgs = Assert<Equals<Awaited<typeof fromDeclaredArgs>, readonly [ExternalUint32Hash, Hex]>>;

// The proof.
// @ts-expect-error the proof is left out: a hex string is not the proof
const _noProof: ArgsFromProof<typeof abi, 'fnEncryptedInput'> = () => [5n, '0x'];
// @ts-expect-error the proof cannot stand for an encrypted input
const _proofAsValue: ArgsFromProof<typeof abi, 'fnEncryptedInput'> = (proof) => [proof, proof];

// The values.
// @ts-expect-error a uint32 input takes a bigint or a string, not a boolean
const _wrongValue: ArgsFromProof<typeof abi, 'fnEncryptedInput'> = (proof) => [true, proof];
// @ts-expect-error too few: the function takes two arguments
const _tooFew: ArgsFromProof<typeof abi, 'fnEncryptedInput'> = () => [5n];
// @ts-expect-error too many: the function takes two arguments
const _tooMany: ArgsFromProof<typeof abi, 'fnEncryptedInput'> = (proof) => [5n, proof, 1n];

// Two `bytes` parameters: the proof in the one right after the encrypted input, and only there.
// function fnProofNotLast(address to, externalEuint64 encryptedAmount, bytes inputProof, bytes data)
const _proofInPlace: ArgsFromProof<typeof abi, 'fnProofNotLast'> = (proof) => [to, 5n, proof, '0x1234'];
// @ts-expect-error the proof is in `data`, and a hex string is where the proof goes
const _proofInData: ArgsFromProof<typeof abi, 'fnProofNotLast'> = (proof) => [to, 5n, '0x1234', proof];
// @ts-expect-error the proof is in `data` too
const _proofTwice: ArgsFromProof<typeof abi, 'fnProofNotLast'> = (proof) => [to, 5n, proof, proof];
// @ts-expect-error the proof is in neither `bytes` parameter
const _proofNowhere: ArgsFromProof<typeof abi, 'fnProofNotLast'> = () => [to, 5n, '0x12', '0x34'];

// A function `encryptCallArgs` refuses has no args to declare: any list is taken, and the error
// comes at `functionName` when the args are passed.
// function fnMissingProofSlot(externalEuint32 amount)
const argsOfRefused: ArgsFromProof<typeof abi, 'fnMissingProofSlot'> = () => [5n];
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error nothing after the encrypted input to take the proof: use client.encryptInputs
  functionName: 'fnMissingProofSlot',
  args: argsOfRefused,
});

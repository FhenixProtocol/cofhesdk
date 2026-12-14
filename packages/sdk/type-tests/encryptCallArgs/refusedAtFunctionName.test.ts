import type { ProofCallProblem } from '../../abi/proofArg.js';
import type { ToldAbout } from './everyFunction.test.js';
import { abi, address, client, to, type Assert, type Equals } from './setup.js';

// ─── Refused at `functionName`: use `client.encryptInputs` ───
//
// The function takes encrypted inputs, and not in the expected layout: all of them next to each other,
// and a `bytes` parameter for their proof right after. No args could be right, so the error is at the
// name, it is the only error, and it names the way out.

// The whole sentence the compiler shows, one for each way the layout can differ.
type _NothingAfterSentence = Assert<
  Equals<
    ProofCallProblem<typeof abi, 'fnMissingProofSlot'>,
    'encryptCallArgs: the function "fnMissingProofSlot" has no parameter after its encrypted inputs to take their proof. Use client.encryptInputs and pass the results the way the contract takes them.'
  >
>;
type _NotBytesAfterSentence = Assert<
  Equals<
    ProofCallProblem<typeof abi, 'fnRunFollowedByNonBytes'>,
    'encryptCallArgs: the function "fnRunFollowedByNonBytes" has a parameter that is not `bytes` right after its encrypted inputs, where their proof goes. Use client.encryptInputs and pass the results the way the contract takes them.'
  >
>;
type _NotAdjacentSentence = Assert<
  Equals<
    ProofCallProblem<typeof abi, 'fnNonContiguousExternals'>,
    'encryptCallArgs: the function "fnNonContiguousExternals" has another parameter between two of its encrypted inputs. Use client.encryptInputs and pass the results the way the contract takes them.'
  >
>;

// function fnMissingProofSlot(externalEuint32 amount)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error nothing after the encrypted input to take the proof: use client.encryptInputs
  functionName: 'fnMissingProofSlot',
  // No error here: the args of a refused function are left unchecked.
  args: () => [5n],
});

// function fnRunFollowedByNonBytes(externalEuint32 a, uint256 value)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error a `uint256` right after the encrypted input, not `bytes`: use client.encryptInputs
  functionName: 'fnRunFollowedByNonBytes',
  args: () => [5n, 1n],
});

// function fnBytes32AfterEncryptedInput(externalEuint32 a, bytes32 salt)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error `bytes32` is not `bytes`: use client.encryptInputs
  functionName: 'fnBytes32AfterEncryptedInput',
  args: (proof) => [5n, proof],
});

// struct SignatureInside { externalEuint32 a; bytes signature; }
// function fnSignatureInsideStruct(SignatureInside bundle)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error the only `bytes` is a field of a struct: use client.encryptInputs
  functionName: 'fnSignatureInsideStruct',
  args: (proof) => [{ a: 5n, signature: proof }],
});

// function fnNonContiguousExternals(externalEuint32 a, address to, externalEuint32 b, bytes signature)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error a plain parameter between two encrypted inputs: use client.encryptInputs
  functionName: 'fnNonContiguousExternals',
  args: (proof) => [1n, to, 2n, proof],
});

// function fnProofBeforeExternals(bytes inputProof, externalEuint32 a)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error the `bytes` comes before the encrypted input, not after: use client.encryptInputs
  functionName: 'fnProofBeforeExternals',
  args: (proof) => [proof, 5n],
});

// One proof covers every encrypted input of a call, so a function that takes two cannot be served.
// function fnTwoRunsTwoProofs(externalEuint32 a, bytes proofA, externalEuint32 b, bytes proofB)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error `proofA` sits between the two encrypted inputs: use client.encryptInputs
  functionName: 'fnTwoRunsTwoProofs',
  args: (proof) => [1n, proof, 2n, '0x'],
});

// ─── Refused at `functionName`: there is nothing to encrypt ───
//
// `client.encryptInputs` would not help here, and the error does not send the caller to it.

type _NothingToEncryptSentence = Assert<
  Equals<
    ProofCallProblem<typeof abi, 'fnNoEncryptedInputs'>,
    `encryptCallArgs: the function "fnNoEncryptedInputs" has no encrypted parameters in this ABI. Call the contract directly. If the function does take encrypted inputs, pass the ABI from the compiler's output.`
  >
>;

// function fnNoEncryptedInputs(uint8 value)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error no encrypted parameters: call the contract directly
  functionName: 'fnNoEncryptedInputs',
  args: () => [5],
});

// function fnEncryptedTypeNotAnInput(euint32 value)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error `euint32` is not an input from a client: call the contract directly
  functionName: 'fnEncryptedTypeNotAnInput',
  args: () => [5n],
});

// An ABI without `internalType`, as `parseAbi` writes it: no parameter can be recognised as encrypted.
declare const abiWithoutInternalType: readonly [
  {
    readonly type: 'function';
    readonly name: 'add';
    readonly stateMutability: 'nonpayable';
    readonly inputs: readonly [
      { readonly name: 'a'; readonly type: 'bytes32' },
      { readonly name: 'proof'; readonly type: 'bytes' },
    ];
    readonly outputs: readonly [];
  },
];
type _WithoutInternalType = Assert<
  Equals<ToldAbout<typeof abiWithoutInternalType, 'add'>, 'call the contract directly'>
>;
client.encryptCallArgs({
  address,
  abi: abiWithoutInternalType,
  // @ts-expect-error no encrypted parameters in this ABI: pass the ABI from the compiler's output
  functionName: 'add',
  args: (proof) => ['0x00', proof],
});

// A name that is not in the ABI: the compiler's own error, and again the only one.
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error no such function in the ABI
  functionName: 'fnEncryptedInpt',
  args: (proof) => [5n, proof],
});

// A function that only reads is not a call to send.
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error a view function
  functionName: 'fnReturnEncrypted',
  args: () => [],
});

import type { Abi, ExtractAbiFunctionNames } from 'abitype';
import type { Account, Chain, Transport, WalletClient } from 'viem';
import type { CofheClient } from '../core/clientTypes.js';
import type { ArgsFromProof } from '../core/index.js';
import type { InputProof, ProofCallProblem, ProofPlacementProblem } from '../abi/proofArg.js';
import type {
  ExternalAddressHash,
  ExternalBoolHash,
  ExternalUint8Hash,
  ExternalUint16Hash,
  ExternalUint32Hash,
  ExternalUint64Hash,
  ExternalUint128Hash,
} from '../core/types.js';
import type {
  BrokenLayoutDetectableABI,
  BrokenLayoutUndetectableABI,
  ExpectedLayoutABI,
  NoEncryptedInputsABI,
  TestABI,
} from '../abi/test/TestABI.js';

// What the compiler says about a call to `client.encryptCallArgs`, case by case.
//
// This file is compiled by `pnpm -C packages/sdk check:types` and is not run: a case passes when the
// file compiles. `@ts-expect-error` marks a line the compiler must refuse, and the line it sits on
// is where the error has to appear.
//
//   1. Every function of the test contract, and what the caller is told about it
//   2. Refused at `functionName`: use `client.encryptInputs`
//   3. Refused at `functionName`: there is nothing to encrypt
//   4. Refused at `args`: the proof
//   5. Refused at `args`: the values
//   6. Accepted: where the encrypted inputs and the proof may sit
//   7. Accepted: the forms an encrypted input takes, and what `execute()` resolves to
//   8. Not checked by the compiler: left to the call, or to the contract
//   9. Args written apart from the call, with `ArgsFromProof`
//  10. The builder that comes back

type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;

declare const client: CofheClient;
declare const walletClient: WalletClient<Transport, Chain, Account>;
declare const abi: typeof TestABI;
const address = '0x0000000000000000000000000000000000000001';
const to = '0x0000000000000000000000000000000000000002';
type Hex = `0x${string}`;

// ─── 1. Every function of the test contract, and what the caller is told about it ────────────────
//
// One table for each group of `ABITest.sol`. A table lists every function of its group, so a function
// added to the contract fails this file until it has a row.
//
//   'handled'                     no error at `functionName`
//   'use client.encryptInputs'    an error at `functionName` that says so in these words
//   'call the contract directly'  an error at `functionName` that says so in these words

// prettier-ignore
type ToldAbout<abi extends Abi, functionName extends string, problem = ProofCallProblem<abi, functionName>> =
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
      // `bytes` is a proof and not ordinary data, so the function is not refused: see section 8.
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

// ─── 2. Refused at `functionName`: use `client.encryptInputs` ────────────────────────────────────
//
// The function takes encrypted inputs and has no `bytes` parameter of its own for their proof. No
// args could be right, so the error is at the name, it is the only error, and it names the way out.

// The whole sentence the compiler shows.
type _UseEncryptInputsSentence = Assert<
  Equals<
    ProofCallProblem<typeof abi, 'fnMissingProofSlot'>,
    'encryptCallArgs: the function "fnMissingProofSlot" has no `bytes` parameter to take the proof of its encrypted inputs. Use client.encryptInputs and pass the results the way the contract takes them.'
  >
>;

// function fnMissingProofSlot(externalEuint32 amount)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error no `bytes` parameter for the proof: use client.encryptInputs
  functionName: 'fnMissingProofSlot',
  // No error here: the args of a refused function are left unchecked.
  args: () => [5n],
});

// function fnRunFollowedByNonBytes(externalEuint32 a, uint256 value)
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error no `bytes` parameter for the proof: use client.encryptInputs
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

// ─── 3. Refused at `functionName`: there is nothing to encrypt ───────────────────────────────────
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

// ─── 4. Refused at `args`: the proof ─────────────────────────────────────────────────────────────
//
// The function is one `encryptCallArgs` handles, so there is no error at `functionName`.

// The sentence for a proof that is left out or written twice.
type ProofOnceSentence =
  'encryptCallArgs: the proof has to be in the args exactly once, in a `bytes` parameter of its own: (proof) => [100n, proof]';
type _ProofLeftOut = Assert<
  Equals<ProofPlacementProblem<typeof abi, 'fnEncryptedInput', readonly [5n, '0x']>, ProofOnceSentence>
>;
type _ProofTwice = Assert<
  Equals<
    ProofPlacementProblem<typeof abi, 'fnTwoBytesAfterRun', readonly [5n, InputProof, InputProof]>,
    ProofOnceSentence
  >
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

// function fnTwoBytesAfterRun(externalEuint32 a, bytes data, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnTwoBytesAfterRun',
  // @ts-expect-error the proof is there twice
  args: (proof) => [5n, proof, proof],
});
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnTwoBytesAfterRun',
  // @ts-expect-error the proof is in neither `bytes` parameter
  args: () => [5n, '0x12', '0x34'],
});

// The proof in a parameter that is not `bytes`: the compiler's own error, at the value.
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

// ─── 5. Refused at `args`: the values ────────────────────────────────────────────────────────────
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

// ─── 6. Accepted: where the encrypted inputs and the proof may sit ───────────────────────────────

// Plain parameters before the encrypted inputs and after the proof.
// function fnMixedStructThenExtra(uint64 value, MixedEncrypted mixed, bytes inputProof, bool flag)
// function fnTwoHashesProofThenExtra(externalEuint32 amount, externalEuint32 fee, bytes signature, string memo)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnTwoHashesProofThenExtra',
  args: (proof) => [100n, 2n, proof, 'memo'],
});

// A plain parameter between two encrypted inputs.
// function fnNonContiguousExternals(externalEuint32 a, address to, externalEuint32 b, bytes signature)
const apart = client
  .encryptCallArgs({ address, abi, functionName: 'fnNonContiguousExternals', args: (proof) => [1n, to, 2n, proof] })
  .execute();
type _Apart = Assert<Equals<Awaited<typeof apart>, readonly [ExternalUint32Hash, Hex, ExternalUint32Hash, Hex]>>;

// The proof before the encrypted input.
// function fnProofBeforeExternals(bytes inputProof, externalEuint32 a)
const proofFirst = client
  .encryptCallArgs({ address, abi, functionName: 'fnProofBeforeExternals', args: (proof) => [proof, 5n] })
  .execute();
type _ProofFirst = Assert<Equals<Awaited<typeof proofFirst>, readonly [Hex, ExternalUint32Hash]>>;

// Two `bytes` parameters: the caller says which one takes the proof.
// function fnTwoBytesAfterRun(externalEuint32 a, bytes data, bytes inputProof)
client.encryptCallArgs({ address, abi, functionName: 'fnTwoBytesAfterRun', args: (proof) => [5n, '0x1234', proof] });
// function fnProofNotLast(address to, externalEuint64 encryptedAmount, bytes inputProof, bytes data)
client.encryptCallArgs({ address, abi, functionName: 'fnProofNotLast', args: (proof) => [to, 5n, proof, '0x1234'] });
// function fnBytesBeforeEncryptedInput(bytes data, externalEuint32 a, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnBytesBeforeEncryptedInput',
  args: (proof) => ['0x1234', 5n, proof],
});

// An overloaded name, with the args of the overload that has encrypted inputs.
// function fnOverloaded(externalEuint32 a, bytes inputProof) and function fnOverloaded(uint256 value)
client.encryptCallArgs({ address, abi, functionName: 'fnOverloaded', args: (proof) => [5n, proof] });

// ─── 7. Accepted: the forms an encrypted input takes, and what `execute()` resolves to ───────────
//
// The caller writes a plain value for each encrypted input; the result has a hash in its place and
// the signature where the proof was.

// One value. A uint takes a bigint or a decimal string.
// function fnEncryptedInput(externalEuint32 inNumber, bytes inputProof)
const oneValue = client
  .encryptCallArgs({ address, abi, functionName: 'fnEncryptedInput', args: (proof) => [5n, proof] })
  .execute();
type _OneValue = Assert<Equals<Awaited<typeof oneValue>, readonly [ExternalUint32Hash, Hex]>>;
client.encryptCallArgs({ address, abi, functionName: 'fnEncryptedInput', args: (proof) => ['5', proof] });

// Every encrypted type.
// function fnAllEncryptedInputs(externalEuint8, externalEuint16, externalEuint32, externalEuint64,
//                               externalEuint128, externalEbool, externalEaddress, bytes inputProof)
const everyType = client
  .encryptCallArgs({
    address,
    abi,
    functionName: 'fnAllEncryptedInputs',
    args: (proof) => [1n, 2n, 3n, 4n, 5n, true, to, proof],
  })
  .execute();
type _EveryType = Assert<
  Equals<
    Awaited<typeof everyType>,
    readonly [
      ExternalUint8Hash,
      ExternalUint16Hash,
      ExternalUint32Hash,
      ExternalUint64Hash,
      ExternalUint128Hash,
      ExternalBoolHash,
      ExternalAddressHash,
      Hex,
    ]
  >
>;

// An array, and an array of fixed length.
// function fnArrayContainsEncryptedInput(externalEuint32[] inEuint32Array, bytes inputProof)
const anArray = client
  .encryptCallArgs({ address, abi, functionName: 'fnArrayContainsEncryptedInput', args: (proof) => [[1n, 2n], proof] })
  .execute();
type _AnArray = Assert<Equals<Awaited<typeof anArray>, readonly [readonly ExternalUint32Hash[], Hex]>>;
// function fnTupleContainsEncryptedInput(externalEuint32[2] inEuint32Array, bytes inputProof)
const fixedArray = client
  .encryptCallArgs({ address, abi, functionName: 'fnTupleContainsEncryptedInput', args: (proof) => [[1n, 2n], proof] })
  .execute();
type _FixedArray = Assert<
  Equals<Awaited<typeof fixedArray>, readonly [readonly [ExternalUint32Hash, ExternalUint32Hash], Hex]>
>;
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnTupleContainsEncryptedInput',
  // @ts-expect-error the array holds exactly two
  args: (proof) => [[1n], proof],
});

// A struct with a plain field beside the encrypted one.
// struct ContainsEncryptedInput { uint256 value; externalEuint32 encryptedInput; }
// function fnStructContainsEncryptedInput(ContainsEncryptedInput containsEncryptedInput, bytes inputProof)
const aStruct = client
  .encryptCallArgs({
    address,
    abi,
    functionName: 'fnStructContainsEncryptedInput',
    args: (proof) => [{ value: 1n, encryptedInput: 5n }, proof],
  })
  .execute();
type _AStruct = Assert<
  Equals<Awaited<typeof aStruct>, readonly [{ value: bigint; encryptedInput: ExternalUint32Hash }, Hex]>
>;

// A struct with a plain field between two encrypted ones, and plain parameters around it.
// struct MixedEncrypted { externalEuint64 a; uint32 c; externalEbool b; }
// function fnMixedStructThenExtra(uint64 value, MixedEncrypted mixed, bytes inputProof, bool flag)
const mixedStruct = client
  .encryptCallArgs({
    address,
    abi,
    functionName: 'fnMixedStructThenExtra',
    args: (proof) => [1n, { a: 5n, c: 7, b: true }, proof, false],
  })
  .execute();
type _MixedStruct = Assert<
  Equals<
    Awaited<typeof mixedStruct>,
    readonly [bigint, { a: ExternalUint64Hash; c: number; b: ExternalBoolHash }, Hex, boolean]
  >
>;

// A struct inside a struct, and an array inside a struct.
// struct NestedEncrypted { uint256 id; ContainsEncryptedInput inner; externalEuint32[] more; }
// function fnNestedStructContainsEncryptedInput(NestedEncrypted nested, bytes inputProof)
const nested = client
  .encryptCallArgs({
    address,
    abi,
    functionName: 'fnNestedStructContainsEncryptedInput',
    args: (proof) => [{ id: 1n, inner: { value: 2n, encryptedInput: 5n }, more: [6n, 7n] }, proof],
  })
  .execute();
type _Nested = Assert<
  Equals<
    Awaited<typeof nested>,
    readonly [
      { id: bigint; inner: { value: bigint; encryptedInput: ExternalUint32Hash }; more: readonly ExternalUint32Hash[] },
      Hex,
    ]
  >
>;

// An array of structs.
// function fnStructArrayContainsEncryptedInput(ContainsEncryptedInput[] orders, bytes inputProof)
const structArray = client
  .encryptCallArgs({
    address,
    abi,
    functionName: 'fnStructArrayContainsEncryptedInput',
    args: (proof) => [[{ value: 1n, encryptedInput: 5n }], proof],
  })
  .execute();
type _StructArray = Assert<
  Equals<Awaited<typeof structArray>, readonly [readonly { value: bigint; encryptedInput: ExternalUint32Hash }[], Hex]>
>;

// A value, a struct and an array side by side.
// function fnMixedFormsSideBySide(externalEuint32 a, ContainsEncryptedInput containsEncryptedInput,
//                                 externalEuint32[] inEuint32Array, bytes inputProof)
client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnMixedFormsSideBySide',
  args: (proof) => [1n, { value: 2n, encryptedInput: 3n }, [4n, 5n], proof],
});

// The result is the `args` of viem's `writeContract`.
async function _send() {
  return walletClient.writeContract({ address, abi, functionName: 'fnEncryptedInput', args: await oneValue });
}

// ─── 8. Not checked by the compiler: left to the call, or to the contract ────────────────────────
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

// ─── 9. Args written apart from the call, with `ArgsFromProof` ───────────────────────────────────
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

// Two `bytes` parameters: the proof in one of them, and only one.
// function fnTwoBytesAfterRun(externalEuint32 a, bytes data, bytes inputProof)
const _proofLast: ArgsFromProof<typeof abi, 'fnTwoBytesAfterRun'> = (proof) => [5n, '0x1234', proof];
const _proofInData: ArgsFromProof<typeof abi, 'fnTwoBytesAfterRun'> = (proof) => [5n, proof, '0x1234'];
// @ts-expect-error the proof is there twice
const _proofTwice: ArgsFromProof<typeof abi, 'fnTwoBytesAfterRun'> = (proof) => [5n, proof, proof];
// @ts-expect-error the proof is in neither `bytes` parameter
const _proofNowhere: ArgsFromProof<typeof abi, 'fnTwoBytesAfterRun'> = () => [5n, '0x12', '0x34'];

// A function `encryptCallArgs` refuses has no args to declare: any list is taken, and the error
// comes at `functionName` when the args are passed.
// function fnMissingProofSlot(externalEuint32 amount)
const argsOfRefused: ArgsFromProof<typeof abi, 'fnMissingProofSlot'> = () => [5n];
client.encryptCallArgs({
  address,
  abi,
  // @ts-expect-error no `bytes` parameter for the proof: use client.encryptInputs
  functionName: 'fnMissingProofSlot',
  args: argsOfRefused,
});

// ─── 10. The builder that comes back ─────────────────────────────────────────────────────────────

const builder = client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnEncryptedInput',
  args: (proof) => [5n, proof],
});

// It can be executed at once: the called contract is the consuming contract unless another is named.
type _ExecutesAtOnce = Assert<Equals<'execute' extends keyof typeof builder ? true : false, true>>;

// The setters keep the result type.
const configured = builder
  .setConsumingContract(to)
  .setAccount(to)
  .setChainId(1)
  .setSecurityZone(0)
  .setUseWorker(false)
  .onStep(() => {})
  .execute();
type _Configured = Assert<Equals<Awaited<typeof configured>, readonly [ExternalUint32Hash, Hex]>>;

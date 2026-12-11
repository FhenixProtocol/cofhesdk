import type {
  ExternalAddressHash,
  ExternalBoolHash,
  ExternalUint8Hash,
  ExternalUint16Hash,
  ExternalUint32Hash,
  ExternalUint64Hash,
  ExternalUint128Hash,
} from '../../core/types.js';
import { abi, address, client, to, walletClient, type Assert, type Equals, type Hex } from './setup.js';

// ─── Accepted: where the encrypted inputs and the proof may sit ───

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

// ─── Accepted: the forms an encrypted input takes, and what `execute()` resolves to ───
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

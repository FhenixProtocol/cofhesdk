// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import '@fhenixprotocol/cofhe-contracts/FHE.sol';

// The functions the SDK's ABI helpers are tested against. Nothing here is deployed.
//
// Encrypted inputs are `external*` ciphertext handles (plain bytes32-based value types).
// The layout the SDK's `encryptCallArgs` expects, stated in the SDK README under
// "Which functions `encryptCallArgs` handles":
//   1. All encrypted inputs sit next to each other, with no other parameter between them.
//   2. An encrypted input is an `external*` value, an array of them, or a struct with at least
//      one inside it, however deeply nested.
//   3. The signature is one `bytes` parameter that comes right after the last encrypted input.
//   4. That one signature covers every encrypted input of the call.
//   5. Other parameters may come before the encrypted inputs.
//   6. Other parameters may come after the signature.
//
// Each function that takes inputs sits in the contract for what `encryptCallArgs` should do with it:
//   ExpectedLayout            handled
//   BrokenLayoutDetectable    rejected, and the caller is sent to `encryptInputs`
//   BrokenLayoutUndetectable  should be rejected, but nothing in the ABI shows it
//   NoEncryptedInputs         rejected, and the caller is sent to a plain contract write
// The SDK's tests run over each contract's ABI as a whole, so a function added to one of them is
// tested without further work. `ABITest` inherits all four and adds the outputs and events.
//
// The build of this package rewrites the SDK's fixture, `packages/sdk/abi/test/TestABI.generated.ts`,
// from this file, and its tests fail if the two differ.

struct ContainsEncryptedInput {
  uint256 value;
  externalEuint32 encryptedInput;
}

struct ContainsEncryptedResult {
  uint256 value;
  euint32 encryptedResult;
}

struct Plain {
  uint256 id;
  address owner;
}

// A plain field between two encrypted ones. The struct still counts as one encrypted input.
struct MixedEncrypted {
  externalEuint64 a;
  uint32 c;
  externalEbool b;
}

// Two levels deep: a struct inside a struct, and an array of encrypted values inside a struct.
struct NestedEncrypted {
  uint256 id;
  ContainsEncryptedInput inner;
  externalEuint32[] more;
}

// The signature travels inside the struct instead of after it.
struct SignatureInside {
  externalEuint32 a;
  bytes signature;
}

// Functions with the expected layout. `encryptCallArgs` handles every one of them.
contract ExpectedLayout {
  function fnEncryptedInput(externalEuint32 inNumber, bytes memory inputProof) public {}

  function fnBlendedInputsIncludingEncryptedInput(
    uint256 value,
    externalEuint32 inNumber,
    bytes memory inputProof
  ) public {}

  function fnAllEncryptedInputs(
    externalEuint8 inEuint8,
    externalEuint16 inEuint16,
    externalEuint32 inEuint32,
    externalEuint64 inEuint64,
    externalEuint128 inEuint128,
    externalEbool inEbool,
    externalEaddress inEaddress,
    bytes memory inputProof
  ) public {}

  function fnStructContainsEncryptedInput(
    ContainsEncryptedInput memory containsEncryptedInput,
    bytes memory inputProof
  ) public {}

  function fnArrayContainsEncryptedInput(externalEuint32[] memory inEuint32Array, bytes memory inputProof) public {}

  function fnTupleContainsEncryptedInput(externalEuint32[2] memory inEuint32Array, bytes memory inputProof) public {}

  function fnStructArrayContainsEncryptedInput(
    ContainsEncryptedInput[] memory orders,
    bytes memory inputProof
  ) public {}

  function fnStructArrayFixedContainsEncryptedInput(
    ContainsEncryptedInput[2] memory orders,
    bytes memory inputProof
  ) public {}

  // A second `bytes` after the signature is an ordinary parameter.
  function fnProofNotLast(
    address to,
    externalEuint64 encryptedAmount,
    bytes memory inputProof,
    bytes memory data
  ) public {}

  function fnTwoHashesProofThenExtra(
    externalEuint32 amount,
    externalEuint32 fee,
    bytes memory signature,
    string memory memo
  ) public {}

  function fnMixedStructThenExtra(
    uint64 value,
    MixedEncrypted memory mixed,
    bytes memory inputProof,
    bool flag
  ) public {}

  // A value, a struct and an array next to each other. All three are encrypted inputs.
  function fnMixedFormsSideBySide(
    externalEuint32 a,
    ContainsEncryptedInput memory containsEncryptedInput,
    externalEuint32[] memory inEuint32Array,
    bytes memory inputProof
  ) public {}

  function fnNestedStructContainsEncryptedInput(NestedEncrypted memory nested, bytes memory inputProof) public {}

  // The earlier `bytes` is not the signature.
  function fnBytesBeforeEncryptedInput(bytes memory data, externalEuint32 a, bytes memory inputProof) public {}

  // A struct with nothing encrypted inside is a plain parameter.
  function fnPlainStructBeforeEncryptedInput(Plain memory plain, externalEuint32 a, bytes memory inputProof) public {}

  // In `ABITest` this is overloaded with the plain `fnOverloaded` of `NoEncryptedInputs`.
  function fnOverloaded(externalEuint32 a, bytes memory inputProof) public {}
}

// Functions whose layout is not the expected one, in a way the ABI shows. `encryptCallArgs` rejects
// them and names the reason. The caller encrypts with `encryptInputs` instead.
contract BrokenLayoutDetectable {
  // A plain parameter sits between the encrypted inputs.
  function fnNonContiguousExternals(
    externalEuint32 a,
    address to,
    externalEuint32 b,
    bytes memory signature
  ) public {}

  // Two encrypted inputs, each with its own signature.
  function fnTwoRunsTwoProofs(
    externalEuint32 a,
    bytes memory proofA,
    externalEuint32 b,
    bytes memory proofB
  ) public {}

  // No signature.
  function fnMissingProofSlot(externalEuint32 amount) public {}

  // The parameter after the encrypted input is not `bytes`.
  function fnRunFollowedByNonBytes(externalEuint32 a, uint256 value) public {}

  // The signature comes before the encrypted input.
  function fnProofBeforeExternals(bytes memory inputProof, externalEuint32 a) public {}

  // `bytes32` is not `bytes`.
  function fnBytes32AfterEncryptedInput(externalEuint32 a, bytes32 salt) public {}

  // The signature is inside the struct, so nothing comes after the encrypted input.
  function fnSignatureInsideStruct(SignatureInside memory bundle) public {}
}

// Functions whose layout is not the expected one, in a way the ABI does not show. A signature is a
// plain `bytes`, so the first `bytes` after the encrypted inputs is taken as the signature whether
// or not it is one. `encryptCallArgs` accepts these and fills the wrong parameter. The tests pin that
// behaviour so that a change to it is noticed.
contract BrokenLayoutUndetectable {
  // `data` sits where the signature belongs.
  function fnTwoBytesAfterRun(externalEuint32 a, bytes memory data, bytes memory inputProof) public {}
}

// Functions with nothing for a client to encrypt.
//
// This is a group of its own because the outcome differs from both of the others. `encryptCallArgs`
// rejects these, as it does a broken layout, and the ABI shows why. But the layout is not wrong:
// there is nothing to lay out. So the advice is different. A function with a broken layout still
// needs encrypting, and its caller is sent to `encryptInputs`. These need no encryption at all, and
// their caller is sent to a plain contract write. One verdict and one message for both would
// mislead one of the two callers.
//
// It is also where an ABI without `internalType` ends up: its encrypted parameters cannot be
// recognised, so every function in it looks like one of these.
contract NoEncryptedInputs {
  function fnNoEncryptedInputs(uint8 value) public {}

  function fnPlainStructArray(Plain[] memory rows) public {}

  // `euint32` is an encrypted value the contract already holds, not an input from a client.
  function fnEncryptedTypeNotAnInput(euint32 value) public {}

  // In `ABITest` this is overloaded with the `fnOverloaded` of `ExpectedLayout`.
  function fnOverloaded(uint256 value) public {}
}

contract ABITest is ExpectedLayout, BrokenLayoutDetectable, BrokenLayoutUndetectable, NoEncryptedInputs {
  euint32 public eNumber;
  uint256 public numberHash;

  euint8 public eUint8;
  euint16 public eUint16;
  euint32 public eUint32;
  euint64 public eUint64;
  euint128 public eUint128;
  ebool public eBool;
  eaddress public eAddress;

  constructor() {
    eUint8 = FHE.asEuint8(1);
    eUint16 = FHE.asEuint16(1);
    eUint32 = FHE.asEuint32(1);
    eUint64 = FHE.asEuint64(1);
    eUint128 = FHE.asEuint128(1);
    eBool = FHE.asEbool(true);
    eAddress = FHE.asEaddress(address(0));
  }

  // OUTPUTS

  function fnReturnNoEncrypted() public pure returns (uint256) {
    return 1;
  }

  function fnReturnEncrypted() public view returns (euint32) {
    return eUint32;
  }

  function fnReturnBlendedIncludingEncrypted() public view returns (uint256, euint32) {
    return (1, eUint32);
  }

  function fnReturnEncryptedArray() public view returns (euint32[] memory) {
    euint32[] memory encryptedArray = new euint32[](1);
    encryptedArray[0] = eUint32;
    return encryptedArray;
  }

  function fnReturnEncryptedStruct() public view returns (ContainsEncryptedResult memory) {
    ContainsEncryptedResult memory encryptedResult = ContainsEncryptedResult({ value: 1, encryptedResult: eUint32 });
    return encryptedResult;
  }

  function fnReturnAllEncrypted() public view returns (euint8, euint16, euint32, euint64, euint128, ebool, eaddress) {
    return (eUint8, eUint16, eUint32, eUint64, eUint128, eBool, eAddress);
  }

  // EVENTS

  event EventNoEncryptedInputs(uint8 value);
  event EncryptedValue(euint32 value);
  event BlendedValue(uint256 value, euint32 encryptedValue);
  event EncryptedArray(euint32[] value);
  event EncryptedStruct(ContainsEncryptedResult value);
  event AllEncrypted(euint8, euint16, euint32, euint64, euint128, ebool, eaddress);
}

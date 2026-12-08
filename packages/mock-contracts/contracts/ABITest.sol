// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import '@fhenixprotocol/cofhe-contracts/FHE.sol';

contract ABITest {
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

  // A plain field between two encrypted ones. The struct is still one member of the run.
  struct MixedEncrypted {
    externalEuint64 a;
    uint32 c;
    externalEbool b;
  }

  // INPUTS
  //
  // Encrypted inputs are `external*` ciphertext handles (plain bytes32-based value types).
  // The convention the SDK's `encryptCall` relies on, stated in the SDK README under
  // "Which functions `encryptCall` handles":
  //   1. The encrypted inputs form a single uninterrupted run of parameters.
  //   2. A parameter in the run is an `external*` value, an array of them, or a struct that
  //      contains at least one at any depth.
  //   3. The run is followed directly by one `bytes` parameter, the signature.
  //   4. That one signature covers every encrypted input of the call.
  //   5. Any parameters may come before the run.
  //   6. Any parameters may come after the signature.
  //
  // `packages/sdk/abi/test/TestABI.ts` holds this contract's ABI. After changing a function here,
  // run `forge build` and copy its entry from `out/ABITest.sol/ABITest.json` into that file.

  // FOLLOW THE CONVENTION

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

  // NOT ENCRYPTED AT ALL

  function fnNoEncryptedInputs(uint8 value) public {}

  function fnPlainStructArray(Plain[] memory rows) public {}

  // BREAK THE CONVENTION

  // Point 1: a plain parameter interrupts the run.
  function fnNonContiguousExternals(
    externalEuint32 a,
    address to,
    externalEuint32 b,
    bytes memory signature
  ) public {}

  // Points 1 and 4: two runs, each with its own signature.
  function fnTwoRunsTwoProofs(
    externalEuint32 a,
    bytes memory proofA,
    externalEuint32 b,
    bytes memory proofB
  ) public {}

  // Point 3: no signature.
  function fnMissingProofSlot(externalEuint32 amount) public {}

  // Point 3: the run is followed by something other than `bytes`.
  function fnRunFollowedByNonBytes(externalEuint32 a, uint256 value) public {}

  // Point 3: the signature comes before the run.
  function fnProofBeforeExternals(bytes memory inputProof, externalEuint32 a) public {}

  // Point 3, and no check can see it: `data` sits where the signature belongs, and both are
  // plain `bytes` in the ABI.
  function fnTwoBytesAfterRun(externalEuint32 a, bytes memory data, bytes memory inputProof) public {}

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

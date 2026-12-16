// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import { CofheTest } from '../contracts/CofheTest.sol';
import { CofheClient } from '../contracts/CofheClient.sol';
import '@fhenixprotocol/cofhe-contracts/FHE.sol';

/// @dev A function with two encrypted parameters and one signature for both, verified two ways.
contract TwoParameterStore {
  euint32 public first;
  euint32 public second;

  /// The obvious way: one `FHE.asEuint32` for each parameter. Each call checks a list of one, and
  /// the signature covers a list of two, so this reverts.
  function storeOneByOne(externalEuint32 a, externalEuint32 b, bytes memory signature) public {
    _store(FHE.asEuint32(a, signature), FHE.asEuint32(b, signature));
  }

  /// The way that works: one verification of both, in the order of the parameters.
  function storeTogether(externalEuint32 a, externalEuint32 b, bytes memory signature) public {
    UnsignedEncryptedInput[] memory inputs = new UnsignedEncryptedInput[](2);
    inputs[0] = UnsignedEncryptedInput(uint256(externalEuint32.unwrap(a)), 0, Utils.EUINT32_TFHE);
    inputs[1] = UnsignedEncryptedInput(uint256(externalEuint32.unwrap(b)), 0, Utils.EUINT32_TFHE);
    bytes32[] memory verified = Impl.verifyBatchInputs(inputs, signature);
    _store(euint32.wrap(verified[0]), euint32.wrap(verified[1]));
  }

  /// One verification of both, in the other order: the list no longer matches the signature.
  function storeTogetherInTheOtherOrder(externalEuint32 a, externalEuint32 b, bytes memory signature) public {
    UnsignedEncryptedInput[] memory inputs = new UnsignedEncryptedInput[](2);
    inputs[0] = UnsignedEncryptedInput(uint256(externalEuint32.unwrap(b)), 0, Utils.EUINT32_TFHE);
    inputs[1] = UnsignedEncryptedInput(uint256(externalEuint32.unwrap(a)), 0, Utils.EUINT32_TFHE);
    Impl.verifyBatchInputs(inputs, signature);
  }

  function _store(euint32 a, euint32 b) private {
    first = a;
    second = b;
    FHE.allowThis(a);
    FHE.allowThis(b);
    FHE.allowSender(a);
    FHE.allowSender(b);
  }
}

/// @notice What a contract has to do with the one signature that covers every encrypted input of a
///         call, when the inputs are separate parameters and not one array.
contract TwoEncryptedParametersTest is CofheTest {
  CofheClient cofheClient;
  TwoParameterStore store;
  address alice;

  externalEuint32 a;
  externalEuint32 b;
  bytes signature;

  function setUp() public {
    deployMocks();
    cofheClient = createCofheClient();
    cofheClient.connect(0xA11CE);
    alice = cofheClient.account();
    store = new TwoParameterStore();

    // What the SDK returns for a call with two encrypted values: two hashes, one signature for both.
    uint32[] memory values = new uint32[](2);
    values[0] = 10;
    values[1] = 20;
    (externalEuint32[] memory hashes, bytes memory sig) = cofheClient.createEuint32sBatch(values, address(store));
    a = hashes[0];
    b = hashes[1];
    signature = sig;
  }

  function testVerifyingEachParameterOnItsOwn_reverts() public {
    vm.expectRevert();
    vm.prank(alice);
    store.storeOneByOne(a, b, signature);
  }

  function testVerifyingBothTogetherInParameterOrder_works() public {
    vm.prank(alice);
    store.storeTogether(a, b, signature);

    expectPlaintext(store.first(), uint32(10));
    expectPlaintext(store.second(), uint32(20));
  }

  function testVerifyingBothTogetherInTheOtherOrder_reverts() public {
    vm.expectRevert();
    vm.prank(alice);
    store.storeTogetherInTheOtherOrder(a, b, signature);
  }
}

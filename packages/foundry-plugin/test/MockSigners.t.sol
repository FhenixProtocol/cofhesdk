// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

import { CofheTest } from '../contracts/CofheTest.sol';
import {
  ZK_VERIFIER_SIGNER_ADDRESS,
  ZK_VERIFIER_SIGNER_PRIVATE_KEY,
  DECRYPT_RESULT_SIGNER_ADDRESS,
  DECRYPT_RESULT_SIGNER_PRIVATE_KEY
} from '@cofhe/mock-contracts/contracts/MockAddresses.sol';

// The mock signers are the ones the SDK signs with. The mock-contracts build checks the constants
// against the SDK's; this checks that what gets deployed uses them.
contract MockSignersTest is CofheTest {
  function setUp() public {
    deployMocks();
  }

  function testSignerAddressesAreTheAddressesOfTheirKeys() public pure {
    assertEq(vm.addr(ZK_VERIFIER_SIGNER_PRIVATE_KEY), ZK_VERIFIER_SIGNER_ADDRESS);
    assertEq(vm.addr(DECRYPT_RESULT_SIGNER_PRIVATE_KEY), DECRYPT_RESULT_SIGNER_ADDRESS);
  }

  function testTaskManagerIsConfiguredWithTheSigners() public view {
    assertEq(mockTaskManager.verifierSigner(), ZK_VERIFIER_SIGNER_ADDRESS);
    assertEq(mockTaskManager.decryptResultSigner(), DECRYPT_RESULT_SIGNER_ADDRESS);
  }
}

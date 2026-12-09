// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import { CofheTest } from '../contracts/CofheTest.sol';
import { ITaskManagerErrors } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/TaskManagerTypes.sol';
import { IAccessControl } from '@openzeppelin/contracts/access/IAccessControl.sol';

/// @notice MockTaskManager inherits the TaskManager's access list, role check included.
///         `deployMocks()` gives TM_ADMIN every role.
contract MockAccessListTest is CofheTest {
  event AccessGranted(address indexed account);
  event AccessRevoked(address indexed account);

  address constant ALICE = address(0xA11CE);
  address constant BOB = address(0xB0B);

  function setUp() public {
    deployMocks();
  }

  function _accounts(address a, address b) internal pure returns (address[] memory accounts) {
    accounts = new address[](2);
    accounts[0] = a;
    accounts[1] = b;
  }

  function testAddToAccessList() public {
    vm.expectEmit(true, false, false, false, address(mockTaskManager));
    emit AccessGranted(ALICE);
    vm.expectEmit(true, false, false, false, address(mockTaskManager));
    emit AccessGranted(BOB);
    vm.prank(TM_ADMIN);
    mockTaskManager.addToAccessList(_accounts(ALICE, BOB));

    assertTrue(mockTaskManager.accessList(ALICE));
    assertTrue(mockTaskManager.accessList(BOB));
  }

  function testRemoveFromAccessList() public {
    vm.prank(TM_ADMIN);
    mockTaskManager.addToAccessList(_accounts(ALICE, BOB));

    address[] memory alice = new address[](1);
    alice[0] = ALICE;
    vm.expectEmit(true, false, false, false, address(mockTaskManager));
    emit AccessRevoked(ALICE);
    vm.prank(TM_ADMIN);
    mockTaskManager.removeFromAccessList(alice);

    assertFalse(mockTaskManager.accessList(ALICE));
    assertTrue(mockTaskManager.accessList(BOB));
  }

  function testRejectsTheZeroAddress() public {
    vm.startPrank(TM_ADMIN);
    vm.expectRevert(ITaskManagerErrors.InvalidAddress.selector);
    mockTaskManager.addToAccessList(_accounts(ALICE, address(0)));

    vm.expectRevert(ITaskManagerErrors.InvalidAddress.selector);
    mockTaskManager.removeFromAccessList(_accounts(address(0), BOB));
    vm.stopPrank();
  }

  function testRejectsACallerWithoutTheRole() public {
    vm.expectRevert(
      abi.encodeWithSelector(
        IAccessControl.AccessControlUnauthorizedAccount.selector,
        ALICE,
        mockTaskManager.ACCESS_LIST_MANAGER_ROLE()
      )
    );
    vm.prank(ALICE);
    mockTaskManager.addToAccessList(_accounts(ALICE, BOB));
  }
}

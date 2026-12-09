// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

import { CofheTest } from '../contracts/CofheTest.sol';

contract MockReinitializationTest is CofheTest {
  function testDeployMocksCanRunTwice() public {
    deployMocks();
    address firstAcl = address(mockAcl);

    deployMocks();

    // The ACL has a fixed address, like the task manager, so a second deployment puts it back in the same place
    assertEq(address(mockAcl), firstAcl, 'second deployment moved the ACL');
    assertEq(address(mockTaskManager.acl()), address(mockAcl), 'TaskManager did not use the new ACL');
    assertEq(address(mockThresholdNetwork.mockAcl()), address(mockAcl), 'threshold network did not use the new ACL');
    assertEq(
      address(mockThresholdNetwork.mockTaskManager()),
      address(mockTaskManager),
      'threshold network did not use the TaskManager'
    );
  }
}

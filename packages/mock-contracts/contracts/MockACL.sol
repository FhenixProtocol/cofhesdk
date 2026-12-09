// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity >=0.8.25 <0.9.0;

import { ACL } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/ACL.sol';

/**
 * @notice The real ACL, placed at a fixed address with its code set directly, not behind a proxy.
 *         Nothing in its behaviour is mocked; it only adds a way to initialize it there.
 */
contract MockACL is ACL {
  error OnlyAdminAllowed(address caller);

  /// @dev keccak256(abi.encode(uint256(keccak256("openzeppelin.storage.Initializable")) - 1)) & ~bytes32(uint256(0xff))
  bytes32 private constant INITIALIZABLE_STORAGE = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

  function exists() public pure returns (bool) {
    return true;
  }

  /**
   * @notice Initializes the mock, or lets its admin initialize it again.
   * @dev    Runs the real `initialize(address, uint48, address)`, which also sets the EIP-712
   *         domain the ACP checks use.
   * @param initialAdmin       Holder of DEFAULT_ADMIN_ROLE (sets the revoker, share registry and task manager).
   * @param initialTaskManager The task manager allowed to drive this ACL.
   */
  function MOCK_initialize(address initialAdmin, address initialTaskManager) public {
    address previousAdmin = defaultAdmin();
    if (previousAdmin != address(0)) {
      if (msg.sender != previousAdmin) revert OnlyAdminAllowed(msg.sender);
      _revokeRole(DEFAULT_ADMIN_ROLE, previousAdmin);
    }

    // The ACL's constructor disables its initializer, for an implementation behind a proxy.
    // Whether that reached this storage depends on how the code was placed (forge runs the
    // constructor at the target address, hardhat_setCode does not), so clear it either way.
    bytes32 slot = INITIALIZABLE_STORAGE;
    assembly {
      sstore(slot, 0)
    }
    initialize(initialAdmin, 0, initialTaskManager);
  }

  /// @dev Exposed for tests that build typed-data digests.
  function hashTypedDataV4(bytes32 structHash) public view virtual returns (bytes32) {
    return _hashTypedDataV4(structHash);
  }
}

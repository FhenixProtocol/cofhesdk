// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity >=0.8.25 <0.9.0;

import { TaskManager, OnlyOwnerAllowed } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/TaskManager.sol';
import { TMCommon } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/TaskManagerTypes.sol';
import { PlaintextsStorage } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/PlaintextsStorage.sol';
import { ACL } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/ACL.sol';
import { FunctionId, Utils } from '@fhenixprotocol/cofhe-contracts/ICofhe.sol';
import { COFHE_ADDRESS_BOOK, TASK_MANAGER_ID } from '@fhenixprotocol/cofhe-contracts/FHE.sol';
import { MockCoFHE } from './MockCoFHE.sol';
import { MockCoFHEAddressBook } from './MockCoFHEAddressBook.sol';
import { MockERC1967Proxy } from './MockERC1967Proxy.sol';
import { MOCKS_ACL_ADDRESS, ZK_VERIFIER_SIGNER_ADDRESS, DECRYPT_RESULT_SIGNER_ADDRESS } from './MockAddresses.sol';

/**
 * @notice The real TaskManager with the work of the coprocessor added on top.
 *
 * Validation, access control, handle derivation, events and decrypt-result handling are all
 * inherited unchanged from cofhe-contracts. This contract only adds what a chain without a
 * coprocessor needs: after a task is created it computes the plaintext result and keeps it next
 * to the handle (`MockCoFHE`), and it logs the `FHE.allow*` calls.
 *
 * It is placed at a fixed address with its code set directly, not behind a proxy, so it has its
 * own `MOCK_initialize`.
 */
contract MockTaskManager is TaskManager, MockCoFHE {
  error OnlySelf();

  /// @dev keccak256(abi.encode(uint256(keccak256("openzeppelin.storage.Initializable")) - 1)) & ~bytes32(uint256(0xff))
  bytes32 private constant INITIALIZABLE_STORAGE = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

  /**
   * @notice Initializes the mock, or lets its admin initialize it again with a new one.
   * @dev    The real `initialize(address, uint48)` runs underneath. On top of it this does the
   *         whole configuration of a mock task manager, so every toolchain that deploys the mocks
   *         gets the same one from this single call:
   *         - `initialOwner` gets every operational role (production splits them across keys);
   *         - it registers itself in the address book FHE.sol resolves the task manager through,
   *           when one is deployed;
   *         - the ACL is the one at `MOCKS_ACL_ADDRESS`;
   *         - security zones 0 and 1 are open;
   *         - the signers are the mock signers the SDK signs with;
   *         - a PlaintextsStorage is deployed for decrypt results.
   *         Change any of it afterwards with the usual setters, as `initialOwner`.
   * @param initialOwner Admin of the mock and holder of every role.
   */
  function MOCK_initialize(address initialOwner) public {
    address previousOwner = defaultAdmin();
    if (previousOwner != address(0)) {
      if (msg.sender != previousOwner) revert OnlyOwnerAllowed(msg.sender);
      _setRoles(previousOwner, false);
      _revokeRole(DEFAULT_ADMIN_ROLE, previousOwner);
    }

    // The TaskManager's constructor disables its initializer, for an implementation behind a
    // proxy. Whether that reached this storage depends on how the code was placed (forge runs the
    // constructor at the target address, hardhat_setCode does not), so clear it either way.
    bytes32 slot = INITIALIZABLE_STORAGE;
    assembly {
      sstore(slot, 0)
    }
    initialize(initialOwner, 0);
    _setRoles(initialOwner, true);

    // FHE.sol finds the task manager through the address book, under the id it was compiled with
    if (COFHE_ADDRESS_BOOK.code.length > 0) {
      MockCoFHEAddressBook(COFHE_ADDRESS_BOOK).setTm(TASK_MANAGER_ID, address(this));
    }

    acl = ACL(MOCKS_ACL_ADDRESS);
    verifierSigner = ZK_VERIFIER_SIGNER_ADDRESS;
    decryptResultSigner = DECRYPT_RESULT_SIGNER_ADDRESS;

    // The bounds are private to the TaskManager, so they go through its setter, as this contract.
    _grantRole(SECURITY_ZONE_MANAGER_ROLE, address(this));
    this.setSecurityZones(0, 1);
    _revokeRole(SECURITY_ZONE_MANAGER_ROLE, address(this));

    // The production contract, behind a proxy as in production, driven by this task manager.
    plaintextsStorage = PlaintextsStorage(
      address(
        new MockERC1967Proxy(
          address(new PlaintextsStorage()),
          abi.encodeCall(PlaintextsStorage.initialize, (initialOwner, 0, address(this)))
        )
      )
    );
  }

  function _setRoles(address account, bool granted) private {
    bytes32[7] memory roles = [
      UPGRADER_ROLE,
      PAUSER_ROLE,
      SECURITY_ZONE_MANAGER_ROLE,
      ACCESS_LIST_MANAGER_ROLE,
      VERIFIER_SIGNER_MANAGER_ROLE,
      DECRYPT_SIGNER_MANAGER_ROLE,
      CONFIG_MANAGER_ROLE
    ];
    for (uint256 i = 0; i < roles.length; i++) {
      if (granted) _grantRole(roles[i], account);
      else _revokeRole(roles[i], account);
    }
  }

  // ---------------------------------------------------------------------------------------
  // Task creation: the real task manager stops at the event, and the coprocessor computes the
  // result later. Here the result is computed and stored in the same call.
  // ---------------------------------------------------------------------------------------

  function createTask(
    uint8 returnType,
    FunctionId funcId,
    uint256[] calldata encryptedHashes,
    uint256[] calldata extraInputs
  ) public override returns (uint256 ctHash) {
    ctHash = super.createTask(returnType, funcId, encryptedHashes, extraInputs);

    uint256[] memory inputs = TMCommon.combineInputs(encryptedHashes, extraInputs);
    uint8 arity = (inputs.length == 1 || funcId == FunctionId.cast) ? 1 : (inputs.length == 2 ? 2 : 3);

    // Under forge, when enabled, the mock-only work runs with gas metering paused; when metered
    // (hardhat) its cost is reported via MockGasConsumed instead.
    (MockGasMode mode, uint256 startGas) = _mockGasTrackStart();
    if (mode != MockGasMode.PAUSED_BY_MOCK) {
      // MEASURE, or the caller's test already paused metering (nothing of ours to leak on revert
      // in either case).
      _mockDispatch(ctHash, funcId, inputs, arity);
      _mockGasTrackEnd(mode, startGas);
      return ctHash;
    }

    // External self-call so a revert inside the mock op can be caught and gas metering resumed
    // before bubbling the original error - otherwise the paused state leaks into the rest of the
    // test and every later call reports ~0 gas. The extra call itself runs unmetered.
    try this.MOCK_dispatchOperation(ctHash, funcId, inputs, arity) {
      _mockGasTrackEnd(mode, startGas);
    } catch (bytes memory err) {
      _mockGasTrackEnd(mode, startGas);
      assembly ('memory-safe') {
        revert(add(err, 0x20), mload(err))
      }
    }
  }

  /// @dev Trampoline for `createTask`'s try/catch; not part of the mocked interface.
  function MOCK_dispatchOperation(uint256 ctHash, FunctionId funcId, uint256[] calldata inputs, uint8 arity) external {
    if (msg.sender != address(this)) revert OnlySelf();
    _mockDispatch(ctHash, funcId, inputs, arity);
  }

  function _mockDispatch(uint256 ctHash, FunctionId funcId, uint256[] memory inputs, uint8 arity) private {
    if (arity == 1) {
      MOCK_unaryOperation(ctHash, funcId, inputs[0]);
    } else if (arity == 2) {
      MOCK_twoInputOperation(ctHash, funcId, inputs[0], inputs[1]);
    } else {
      MOCK_threeInputOperation(ctHash, funcId, inputs[0], inputs[1], inputs[2]);
    }
  }

  function createRandomTask(uint8 returnType, uint256 seed, int32 securityZone) public override returns (uint256 ctHash) {
    ctHash = super.createRandomTask(returnType, seed, securityZone);

    // An ebool is stored as 0 or 1, but its type mask keeps 8 bits, so take one bit for it.
    (MockGasMode mode, uint256 startGas) = _mockGasTrackStart();
    uint256 value = uint256(keccak256(abi.encode(ctHash)));
    if (returnType == Utils.EBOOL_TFHE) value &= 1;
    _set(ctHash, value);
    _mockGasTrackEnd(mode, startGas);
  }

  // ---------------------------------------------------------------------------------------
  // Access: unchanged, with a log line after each call.
  // ---------------------------------------------------------------------------------------

  function allow(uint256 ctHash, address account) public override {
    super.allow(ctHash, account);
    MOCK_trackedLogAllow(account == msg.sender ? 'FHE.allowThis' : 'FHE.allow', ctHash, account);
  }

  function allowGlobal(uint256 ctHash) public override {
    super.allowGlobal(ctHash);
    MOCK_trackedLogAllow('FHE.allowGlobal', ctHash, msg.sender);
  }

  function allowTransient(uint256 ctHash, address account) public override {
    super.allowTransient(ctHash, account);
    MOCK_trackedLogAllow('FHE.allowTransient', ctHash, account);
  }

  function allowForDecryption(uint256 ctHash) public override {
    super.allowForDecryption(ctHash);
    MOCK_trackedLogAllow('FHE.allowForDecryption', ctHash, msg.sender);
  }

  function shareCtHash(uint256 ctHash, address receiver) public override {
    super.shareCtHash(ctHash, receiver);
    MOCK_trackedLogAllow('FHE.share', ctHash, receiver);
  }

  function receiveCtHash(uint256 ctHash, address expectedSharer) public override {
    super.receiveCtHash(ctHash, expectedSharer);
    MOCK_trackedLogAllow('FHE.receive', ctHash, expectedSharer);
  }
}

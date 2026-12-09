// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import { Test } from 'forge-std/Test.sol';
import { CofheTest } from '../contracts/CofheTest.sol';
import { CofheClient, SharedACPExport } from '../contracts/CofheClient.sol';
import { ACP } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/Permissioned.sol';
import { ZK_VERIFIER_SIGNER_ADDRESS } from '@cofhe/mock-contracts/contracts/MockAddresses.sol';
import '@fhenixprotocol/cofhe-contracts/FHE.sol';

/// @dev Helper contract that stores encrypted values and exposes ACL operations.
///      Deployed inside tests to act as the "application contract" that manages ciphertext handles.
contract EncryptedValueStore {
  euint32 public storedEuint32;
  ebool public storedEbool;
  euint8 public storedEuint8;
  euint16 public storedEuint16;
  euint64 public storedEuint64;
  euint128 public storedEuint128;
  eaddress public storedEaddress;

  function storeEbool(externalEbool input, bytes memory proof) public {
    storedEbool = FHE.asEbool(input, proof);
    FHE.allowThis(storedEbool);
    FHE.allowSender(storedEbool);
  }

  function storeEboolBatch(externalEbool[] memory hashes, bytes memory signature) public {
    storedEbool = FHE.asEbools(hashes, signature)[0];
    FHE.allowThis(storedEbool);
    FHE.allowSender(storedEbool);
  }

  function storeEuint8(externalEuint8 input, bytes memory proof) public {
    storedEuint8 = FHE.asEuint8(input, proof);
    FHE.allowThis(storedEuint8);
    FHE.allowSender(storedEuint8);
  }

  function storeEuint8Batch(externalEuint8[] memory hashes, bytes memory signature) public {
    storedEuint8 = FHE.asEuint8s(hashes, signature)[0];
    FHE.allowThis(storedEuint8);
    FHE.allowSender(storedEuint8);
  }

  function storeEuint16(externalEuint16 input, bytes memory proof) public {
    storedEuint16 = FHE.asEuint16(input, proof);
    FHE.allowThis(storedEuint16);
    FHE.allowSender(storedEuint16);
  }

  function storeEuint16Batch(externalEuint16[] memory hashes, bytes memory signature) public {
    storedEuint16 = FHE.asEuint16s(hashes, signature)[0];
    FHE.allowThis(storedEuint16);
    FHE.allowSender(storedEuint16);
  }

  function storeEuint32(externalEuint32 input, bytes memory proof) public {
    storedEuint32 = FHE.asEuint32(input, proof);
    FHE.allowThis(storedEuint32);
    FHE.allowSender(storedEuint32);
  }

  function storeEuint32Batch(externalEuint32[] memory hashes, bytes memory signature) public {
    storedEuint32 = FHE.asEuint32s(hashes, signature)[0];
    FHE.allowThis(storedEuint32);
    FHE.allowSender(storedEuint32);
  }

  function storeEuint32Trivial(uint32 value) public {
    storedEuint32 = FHE.asEuint32(value);
    FHE.allowThis(storedEuint32);
    FHE.allowSender(storedEuint32);
  }

  function storeEuint64(externalEuint64 input, bytes memory proof) public {
    storedEuint64 = FHE.asEuint64(input, proof);
    FHE.allowThis(storedEuint64);
    FHE.allowSender(storedEuint64);
  }

  function storeEuint64Batch(externalEuint64[] memory hashes, bytes memory signature) public {
    storedEuint64 = FHE.asEuint64s(hashes, signature)[0];
    FHE.allowThis(storedEuint64);
    FHE.allowSender(storedEuint64);
  }

  function storeEuint128(externalEuint128 input, bytes memory proof) public {
    storedEuint128 = FHE.asEuint128(input, proof);
    FHE.allowThis(storedEuint128);
    FHE.allowSender(storedEuint128);
  }

  function storeEuint128Batch(externalEuint128[] memory hashes, bytes memory signature) public {
    storedEuint128 = FHE.asEuint128s(hashes, signature)[0];
    FHE.allowThis(storedEuint128);
    FHE.allowSender(storedEuint128);
  }

  function storeEaddress(externalEaddress input, bytes memory proof) public {
    storedEaddress = FHE.asEaddress(input, proof);
    FHE.allowThis(storedEaddress);
    FHE.allowSender(storedEaddress);
  }

  function storeEaddressBatch(externalEaddress[] memory hashes, bytes memory signature) public {
    storedEaddress = FHE.asEaddresses(hashes, signature)[0];
    FHE.allowThis(storedEaddress);
    FHE.allowSender(storedEaddress);
  }

  function allowAccount(address account) public {
    FHE.allow(storedEuint32, account);
  }

  function makeGlobal() public {
    FHE.allowGlobal(storedEuint32);
  }

  function publishResult(uint32 result, bytes memory signature) external {
    FHE.publishDecryptResult(storedEuint32, result, signature);
  }

  function getResult() public view returns (uint32) {
    return FHE.getDecryptResult(storedEuint32);
  }

  function getResultSafe() public view returns (uint32 value, bool decrypted) {
    return FHE.getDecryptResultSafe(storedEuint32);
  }
}

// ============================================================
//                    CofheTestUtils Tests
// ============================================================

contract CofheTestUtilsTest is CofheTest {
  function setUp() public {
    deployMocks();
  }

  // --------------- deployMocks ---------------

  function testDeployMocks_contractsExist() public view {
    assertGt(address(mockAddressBook).code.length, 0);
    assertGt(address(mockTaskManager).code.length, 0);
    assertGt(address(mockAcl).code.length, 0);
    assertGt(address(mockZkVerifier).code.length, 0);
    assertGt(address(mockThresholdNetwork).code.length, 0);
  }

  function testDeployMocks_contractsLinked() public view {
    assertEq(address(mockAddressBook), COFHE_ADDRESS_BOOK);
    assertEq(mockAddressBook.getTm(TASK_MANAGER_ID), address(mockTaskManager));
    assertEq(mockAcl.getTaskManagerAddress(), address(mockTaskManager));
    assertEq(address(mockTaskManager.acl()), address(mockAcl));
    assertEq(address(mockThresholdNetwork.mockTaskManager()), address(mockTaskManager));
    assertEq(address(mockThresholdNetwork.mockAcl()), address(mockAcl));
  }

  function testDeployMocks_signersFunded() public view {
    assertTrue(ZK_VERIFIER_SIGNER_ADDRESS.balance >= 10 ether);
  }

  // --------------- createCofheClient ---------------

  function testCreateCofheClient_returnsValidClient() public {
    CofheClient client = createCofheClient();
    assertTrue(address(client) != address(0));
  }

  // --------------- getPlaintext / expectPlaintext (basic) ---------------

  function testGetPlaintext_storedValue() public {
    euint32 e = FHE.asEuint32(42);
    assertEq(getPlaintext(e), 42);
  }

  // --------------- getPlaintext ---------------

  function testGetPlaintext_bytes32() public {
    euint32 e = FHE.asEuint32(77);
    assertEq(getPlaintext(euint32.unwrap(e)), 77);
  }

  function testGetPlaintext_ebool() public {
    ebool eTrue = FHE.asEbool(true);
    ebool eFalse = FHE.asEbool(false);
    assertTrue(getPlaintext(eTrue));
    assertFalse(getPlaintext(eFalse));
  }

  function testGetPlaintext_euint8() public {
    euint8 e = FHE.asEuint8(200);
    assertEq(getPlaintext(e), 200);
  }

  function testGetPlaintext_euint16() public {
    euint16 e = FHE.asEuint16(50000);
    assertEq(getPlaintext(e), 50000);
  }

  function testGetPlaintext_euint32() public {
    euint32 e = FHE.asEuint32(123456);
    assertEq(getPlaintext(e), 123456);
  }

  function testGetPlaintext_euint64() public {
    euint64 e = FHE.asEuint64(1e18);
    assertEq(getPlaintext(e), uint64(1e18));
  }

  function testGetPlaintext_euint128() public {
    euint128 e = FHE.asEuint128(type(uint128).max);
    assertEq(getPlaintext(e), type(uint128).max);
  }

  function testGetPlaintext_eaddress() public {
    address target = address(0xBEEF);
    eaddress e = FHE.asEaddress(target);
    assertEq(getPlaintext(e), target);
  }

  function testGetPlaintext_reverts_nonExistent() public {
    vm.expectRevert('CofheTest: plaintext does not exist');
    this.getPlaintext(bytes32(uint256(999999)));
  }

  // --------------- expectPlaintext ---------------

  function testExpectPlaintext_withMessage() public {
    euint32 e = FHE.asEuint32(42);
    expectPlaintext(e, uint32(42), 'euint32 should be 42');
  }

  function testExpectPlaintext_ebool() public {
    ebool e = FHE.asEbool(true);
    expectPlaintext(e, true);
  }

  function testExpectPlaintext_euint8() public {
    euint8 e = FHE.asEuint8(255);
    expectPlaintext(e, uint8(255));
  }

  function testExpectPlaintext_euint16() public {
    euint16 e = FHE.asEuint16(1000);
    expectPlaintext(e, uint16(1000));
  }

  function testExpectPlaintext_euint64() public {
    euint64 e = FHE.asEuint64(1e15);
    expectPlaintext(e, uint64(1e15));
  }

  function testExpectPlaintext_euint128() public {
    euint128 e = FHE.asEuint128(1e30);
    expectPlaintext(e, uint128(1e30));
  }

  function testExpectPlaintext_eaddress() public {
    address target = address(0xCAFE);
    eaddress e = FHE.asEaddress(target);
    expectPlaintext(e, target);
  }

  function testExpectPlaintext_ebool_withMessage() public {
    ebool e = FHE.asEbool(false);
    expectPlaintext(e, false, 'should be false');
  }

  function testExpectPlaintext_eaddress_withMessage() public {
    address target = address(0xDEAD);
    eaddress e = FHE.asEaddress(target);
    expectPlaintext(e, target, 'address mismatch');
  }

  // --------------- enableLogs / disableLogs ---------------

  function testEnableLogs_smokeTest() public {
    enableLogs();
    disableLogs();
  }
}

// ============================================================
//                      CofheClient Tests
// ============================================================

contract CofheClientTest is CofheTest {
  CofheClient private cofheClient;
  EncryptedValueStore private store;

  uint256 private constant ALICE_PKEY = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
  uint256 private constant BOB_PKEY = 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a;
  uint256 private constant CHARLIE_PKEY = 0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6;

  function setUp() public {
    deployMocks();
    cofheClient = createCofheClient();
    cofheClient.connect(ALICE_PKEY);
    store = new EncryptedValueStore();
  }

  // --------------- connect / account ---------------

  function testConnect_setsAccount() public view {
    address expected = vm.addr(ALICE_PKEY);
    assertEq(cofheClient.account(), expected);
  }

  function testAccount_revertsWhenNotConnected() public {
    CofheClient unconnected = createCofheClient();
    vm.expectRevert('CofheClient: not connected');
    unconnected.account();
  }

  function testConnect_canReconnect() public {
    cofheClient.connect(BOB_PKEY);
    assertEq(cofheClient.account(), vm.addr(BOB_PKEY));
  }

  // --------------- createExternal* (hash plus proof, batch of one) ---------------

  function testCreateExternalEbool_true() public {
    (externalEbool hash, bytes memory proof) = cofheClient.createExternalEbool(true, address(store));
    externalEbool[] memory hashes = new externalEbool[](1);
    hashes[0] = hash;
    vm.prank(cofheClient.account());
    store.storeEboolBatch(hashes, proof);
    assertTrue(getPlaintext(store.storedEbool()));
  }

  function testCreateExternalEbool_false() public {
    (externalEbool hash, bytes memory proof) = cofheClient.createExternalEbool(false, address(store));
    externalEbool[] memory hashes = new externalEbool[](1);
    hashes[0] = hash;
    vm.prank(cofheClient.account());
    store.storeEboolBatch(hashes, proof);
    assertFalse(getPlaintext(store.storedEbool()));
  }

  function testCreateExternalEuint8() public {
    (externalEuint8 hash, bytes memory proof) = cofheClient.createExternalEuint8(42, address(store));
    externalEuint8[] memory hashes = new externalEuint8[](1);
    hashes[0] = hash;
    vm.prank(cofheClient.account());
    store.storeEuint8Batch(hashes, proof);
    assertEq(getPlaintext(store.storedEuint8()), 42);
  }

  function testCreateExternalEuint16() public {
    (externalEuint16 hash, bytes memory proof) = cofheClient.createExternalEuint16(1234, address(store));
    externalEuint16[] memory hashes = new externalEuint16[](1);
    hashes[0] = hash;
    vm.prank(cofheClient.account());
    store.storeEuint16Batch(hashes, proof);
    assertEq(getPlaintext(store.storedEuint16()), 1234);
  }

  function testCreateExternalEuint32_fuzz(uint32 n) public {
    (externalEuint32 hash, bytes memory proof) = cofheClient.createExternalEuint32(n, address(store));
    externalEuint32[] memory hashes = new externalEuint32[](1);
    hashes[0] = hash;
    vm.prank(cofheClient.account());
    store.storeEuint32Batch(hashes, proof);
    assertEq(getPlaintext(store.storedEuint32()), n);
  }

  function testCreateExternalEuint64() public {
    uint64 val = 1e18;
    (externalEuint64 hash, bytes memory proof) = cofheClient.createExternalEuint64(val, address(store));
    externalEuint64[] memory hashes = new externalEuint64[](1);
    hashes[0] = hash;
    vm.prank(cofheClient.account());
    store.storeEuint64Batch(hashes, proof);
    assertEq(getPlaintext(store.storedEuint64()), val);
  }

  function testCreateExternalEuint128() public {
    uint128 val = type(uint128).max;
    (externalEuint128 hash, bytes memory proof) = cofheClient.createExternalEuint128(val, address(store));
    externalEuint128[] memory hashes = new externalEuint128[](1);
    hashes[0] = hash;
    vm.prank(cofheClient.account());
    store.storeEuint128Batch(hashes, proof);
    assertEq(getPlaintext(store.storedEuint128()), val);
  }

  function testCreateExternalEaddress() public {
    address target = address(0xBEEFCAFE);
    (externalEaddress hash, bytes memory proof) = cofheClient.createExternalEaddress(target, address(store));
    externalEaddress[] memory hashes = new externalEaddress[](1);
    hashes[0] = hash;
    vm.prank(cofheClient.account());
    store.storeEaddressBatch(hashes, proof);
    assertEq(getPlaintext(store.storedEaddress()), target);
  }

  // --------------- consuming contract binding ---------------

  function testCreateExternalEuint32_revertsWhenConsumingContractIsZeroAddress() public {
    vm.expectRevert('CofheClient: consuming contract must not be the zero address');
    cofheClient.createExternalEuint32(42, address(0));
  }

  function testCreateExternalEuint32_revertsWhenConsumedByWrongContract() public {
    EncryptedValueStore otherStore = new EncryptedValueStore();

    // Signed for `store`, but consumed via `otherStore`.
    (externalEuint32 hash, bytes memory proof) = cofheClient.createExternalEuint32(42, address(store));
    externalEuint32[] memory hashes = new externalEuint32[](1);
    hashes[0] = hash;
    address alice = cofheClient.account();

    vm.expectRevert();
    vm.prank(alice);
    otherStore.storeEuint32Batch(hashes, proof);
  }

  function testCreateEuint32sBatch_revertsWhenConsumedByWrongContract() public {
    EncryptedValueStore otherStore = new EncryptedValueStore();

    uint32[] memory values = new uint32[](2);
    values[0] = 11;
    values[1] = 22;

    // The whole batch is bound to `store` by the single shared signature.
    (externalEuint32[] memory hashes, bytes memory signature) = cofheClient.createEuint32sBatch(
      values,
      address(store)
    );
    address alice = cofheClient.account();

    vm.expectRevert();
    vm.prank(alice);
    otherStore.storeEuint32Batch(hashes, signature);
  }

  // --------------- decryptForTx_withoutACP ---------------

  function testDecryptForTx_withoutACP() public {
    uint32 plainValue = 42;

    vm.prank(cofheClient.account());
    store.storeEuint32Trivial(plainValue);
    store.makeGlobal();

    bytes32 ctHash = euint32.unwrap(store.storedEuint32());
    (bytes32 ct, uint256 decrypted, bytes memory sig) = cofheClient.decryptForTx_withoutACP(ctHash);

    assertEq(ct, ctHash);
    assertEq(decrypted, plainValue);
    assertTrue(sig.length > 0);
  }

  function testDecryptForTx_withoutACP_revertsIfNotGlobal() public {
    vm.prank(cofheClient.account());
    store.storeEuint32Trivial(42);

    bytes32 ctHash = euint32.unwrap(store.storedEuint32());
    vm.expectRevert();
    cofheClient.decryptForTx_withoutACP(ctHash);
  }

  // --------------- decryptForTx_withACP ---------------

  function testDecryptForTx_withACP() public {
    uint32 plainValue = 99;

    vm.prank(cofheClient.account());
    store.storeEuint32Trivial(plainValue);
    store.allowAccount(cofheClient.account());

    ACP memory acp = cofheClient.ACP_createSelf();
    bytes32 ctHash = euint32.unwrap(store.storedEuint32());

    (bytes32 ct, uint256 decrypted, bytes memory sig) = cofheClient.decryptForTx_withACP(ctHash, acp);

    assertEq(ct, ctHash);
    assertEq(decrypted, plainValue);
    assertTrue(sig.length > 0);
  }

  function testDecryptForTx_withACP_revertsWithoutAllow() public {
    // Store as a different address so Alice is NOT in the ACL
    store.storeEuint32Trivial(99);

    ACP memory acp = cofheClient.ACP_createSelf();
    bytes32 ctHash = euint32.unwrap(store.storedEuint32());

    vm.expectRevert();
    cofheClient.decryptForTx_withACP(ctHash, acp);
  }

  // --------------- publishDecryptResult full flow ---------------

  function testPublishDecryptResult_fullFlow() public {
    uint32 plainValue = 55;

    vm.prank(cofheClient.account());
    store.storeEuint32Trivial(plainValue);
    store.makeGlobal();

    bytes32 ctHash = euint32.unwrap(store.storedEuint32());
    (, uint256 decrypted, bytes memory sig) = cofheClient.decryptForTx_withoutACP(ctHash);

    store.publishResult(uint32(decrypted), sig);

    assertEq(store.getResult(), plainValue);
  }

  function testPublishDecryptResult_getResultSafe() public {
    uint32 plainValue = 77;

    vm.prank(cofheClient.account());
    store.storeEuint32Trivial(plainValue);
    store.makeGlobal();

    // Before publish, getResultSafe should return not-decrypted
    (uint32 valBefore, bool decryptedBefore) = store.getResultSafe();
    assertFalse(decryptedBefore);
    assertEq(valBefore, 0);

    bytes32 ctHash = euint32.unwrap(store.storedEuint32());
    (, uint256 decrypted, bytes memory sig) = cofheClient.decryptForTx_withoutACP(ctHash);
    store.publishResult(uint32(decrypted), sig);

    (uint32 valAfter, bool decryptedAfter) = store.getResultSafe();
    assertTrue(decryptedAfter);
    assertEq(valAfter, plainValue);
  }

  // --------------- decryptForView ---------------

  function testDecryptForView() public {
    uint32 plainValue = 123;

    vm.prank(cofheClient.account());
    store.storeEuint32Trivial(plainValue);
    store.allowAccount(cofheClient.account());

    ACP memory acp = cofheClient.ACP_createSelf();
    bytes32 ctHash = euint32.unwrap(store.storedEuint32());

    uint256 unsealed = cofheClient.decryptForView(ctHash, acp);
    assertEq(unsealed, plainValue);
  }

  function testDecryptForView_revertsWithoutPermission() public {
    // Store as a different address so Alice is NOT in the ACL
    store.storeEuint32Trivial(123);

    ACP memory acp = cofheClient.ACP_createSelf();
    bytes32 ctHash = euint32.unwrap(store.storedEuint32());

    vm.expectRevert();
    cofheClient.decryptForView(ctHash, acp);
  }

  // --------------- ACP_createSelf ---------------

  function testACPCreateSelf_isValid() public view {
    ACP memory acp = cofheClient.ACP_createSelf();

    assertEq(acp.issuer, cofheClient.account());
    assertEq(acp.recipient, address(0));
    assertTrue(acp.sealingKey != bytes32(0));
    assertTrue(acp.issuerSignature.length > 0);

    bool valid = mockAcl.checkPermissionValidity(acp);
    assertTrue(valid);
  }

  // --------------- ACP_createShared ---------------

  function testACPCreateShared_isValid() public view {
    address bob = vm.addr(BOB_PKEY);
    ACP memory acp = cofheClient.ACP_createShared(bob);

    assertEq(acp.issuer, cofheClient.account());
    assertEq(acp.recipient, bob);
    assertEq(acp.sealingKey, bytes32(0));
    assertTrue(acp.issuerSignature.length > 0);
  }

  // --------------- ACP_exportShared / ACP_importShared ---------------

  function testACPExportImportShared() public {
    address bob = vm.addr(BOB_PKEY);

    // Alice creates a shared acp for Bob
    ACP memory aliceACP = cofheClient.ACP_createShared(bob);
    SharedACPExport memory exported = cofheClient.ACP_exportShared(aliceACP);

    assertEq(exported.issuer, cofheClient.account());
    assertEq(exported.recipient, bob);

    // Bob imports the shared acp
    CofheClient bobClient = createCofheClient();
    bobClient.connect(BOB_PKEY);

    ACP memory bobACP = bobClient.ACP_importShared(exported);

    assertEq(bobACP.issuer, cofheClient.account());
    assertEq(bobACP.recipient, bob);
    assertTrue(bobACP.sealingKey != bytes32(0));
    assertTrue(bobACP.recipientSignature.length > 0);

    bool valid = mockAcl.checkPermissionValidity(bobACP);
    assertTrue(valid);
  }

  function testACPImportShared_recipientMismatch_reverts() public {
    address bob = vm.addr(BOB_PKEY);

    // Alice creates a shared acp for Bob
    ACP memory aliceACP = cofheClient.ACP_createShared(bob);
    SharedACPExport memory exported = cofheClient.ACP_exportShared(aliceACP);

    // Charlie tries to import Bob's acp
    CofheClient charlieClient = createCofheClient();
    charlieClient.connect(CHARLIE_PKEY);

    vm.expectRevert('CofheClient: recipient mismatch');
    charlieClient.ACP_importShared(exported);
  }

  // --------------- Shared acp decrypt flow (end-to-end) ---------------

  function testACPSharedDecryptFlow() public {
    uint32 plainValue = 200;
    address alice = cofheClient.account();
    address bob = vm.addr(BOB_PKEY);

    // Alice stores an encrypted value and allows herself
    vm.prank(alice);
    store.storeEuint32Trivial(plainValue);
    store.allowAccount(alice);

    // Alice creates a shared acp for Bob
    ACP memory aliceACP = cofheClient.ACP_createShared(bob);
    SharedACPExport memory exported = cofheClient.ACP_exportShared(aliceACP);

    // Bob imports the shared acp
    CofheClient bobClient = createCofheClient();
    bobClient.connect(BOB_PKEY);
    ACP memory bobACP = bobClient.ACP_importShared(exported);

    bytes32 ctHash = euint32.unwrap(store.storedEuint32());

    // Bob uses the shared acp to decrypt Alice's data via decryptForView
    uint256 unsealed = bobClient.decryptForView(ctHash, bobACP);
    assertEq(unsealed, plainValue);
  }

  // --------------- onlyConnected modifier ---------------

  function testCreateExternalEuint32_revertsWhenNotConnected() public {
    CofheClient unconnected = createCofheClient();
    vm.expectRevert('CofheClient: not connected');
    unconnected.createExternalEuint32(42, address(store));
  }

  function testDecryptForTx_revertsWhenNotConnected() public {
    CofheClient unconnected = createCofheClient();
    vm.expectRevert('CofheClient: not connected');
    unconnected.decryptForTx_withoutACP(bytes32(uint256(1)));
  }

  function testDecryptForView_revertsWhenNotConnected() public {
    CofheClient unconnected = createCofheClient();
    ACP memory p;
    vm.expectRevert('CofheClient: not connected');
    unconnected.decryptForView(bytes32(uint256(1)), p);
  }

  function testACPCreateSelf_revertsWhenNotConnected() public {
    CofheClient unconnected = createCofheClient();
    vm.expectRevert('CofheClient: not connected');
    unconnected.ACP_createSelf();
  }
}

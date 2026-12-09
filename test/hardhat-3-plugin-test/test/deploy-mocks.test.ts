import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { network } from 'hardhat';
import {
  COFHE_ADDRESS_BOOK_ADDRESS,
  TASK_MANAGER_ID,
  MOCKS_TASK_MANAGER_ADDRESS,
  MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY,
  MOCKS_ZK_VERIFIER_ADDRESS,
  MOCKS_THRESHOLD_NETWORK_ADDRESS,
  MOCKS_ZK_VERIFIER_SIGNER_ADDRESS,
  FheTypes,
} from '@cofhe/sdk';
import { privateKeyToAccount } from 'viem/accounts';
import { expectRevert, hasCode } from './helpers.js';

describe('Deploy Mocks', async () => {
  const { viem, cofhe } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const walletClients = await viem.getWalletClients();
  const [walletClient, attackerClient] = walletClients;

  const zeroAddress = '0x0000000000000000000000000000000000000000' as const;
  const zeroBytes32 = `0x${'00'.repeat(32)}` as const;

  it('MockCoFHEAddressBook is deployed at the address FHE.sol resolves through', async () => {
    const { address } = cofhe.mocks.MockCoFHEAddressBook;
    assert.equal(address.toLowerCase(), COFHE_ADDRESS_BOOK_ADDRESS.toLowerCase());
    assert.ok(await hasCode(publicClient, address));
  });

  it('MockTaskManager is deployed at the expected fixed address', async () => {
    const { address } = cofhe.mocks.MockTaskManager;
    assert.equal(address.toLowerCase(), MOCKS_TASK_MANAGER_ADDRESS.toLowerCase());
    assert.ok(await hasCode(publicClient, address));
  });

  it('MockCoFHEAddressBook resolves TASK_MANAGER_ID to MockTaskManager', async () => {
    const tm = await publicClient.readContract({
      ...cofhe.mocks.MockCoFHEAddressBook,
      functionName: 'getTm',
      args: [TASK_MANAGER_ID],
    });
    assert.equal(tm.toLowerCase(), MOCKS_TASK_MANAGER_ADDRESS.toLowerCase());
  });

  it('MockACL is bound to MockTaskManager', async () => {
    const tm = await publicClient.readContract({
      ...cofhe.mocks.MockACL,
      functionName: 'getTaskManagerAddress',
    });
    assert.equal(tm.toLowerCase(), MOCKS_TASK_MANAGER_ADDRESS.toLowerCase());
  });

  it('MockTaskManager is initialized and has decryptResultSigner configured', async () => {
    const isInitialized = await publicClient.readContract({
      ...cofhe.mocks.MockTaskManager,
      functionName: 'isInitialized',
    });
    assert.equal(isInitialized, true);

    const decryptResultSigner = await publicClient.readContract({
      ...cofhe.mocks.MockTaskManager,
      functionName: 'decryptResultSigner',
    });

    const expectedDecryptSigner = privateKeyToAccount(MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY).address;
    assert.equal(decryptResultSigner.toLowerCase(), expectedDecryptSigner.toLowerCase());
    assert.notEqual(decryptResultSigner.toLowerCase(), zeroAddress.toLowerCase());
  });

  it('MockACL is deployed and its address matches TaskManager.acl()', async () => {
    const { address } = cofhe.mocks.MockACL;
    const aclFromTm = await publicClient.readContract({
      ...cofhe.mocks.MockTaskManager,
      functionName: 'acl',
    });
    assert.equal(address.toLowerCase(), aclFromTm.toLowerCase());
    assert.ok(await hasCode(publicClient, address));
  });

  it('MockZkVerifier is deployed at the expected fixed address', async () => {
    const { address } = cofhe.mocks.MockZkVerifier;
    assert.equal(address.toLowerCase(), MOCKS_ZK_VERIFIER_ADDRESS.toLowerCase());
    assert.ok(await hasCode(publicClient, address));
  });

  it('MockZkVerifier can insert ctHashes into MockTaskManager mockStorage', async () => {
    assert.ok(walletClient, 'walletClient not available');

    const user = walletClient.account?.address;
    assert.ok(user);

    const chainId = await publicClient.getChainId();
    const value = 123n;
    const ctHash = await publicClient.readContract({
      ...cofhe.mocks.MockZkVerifier,
      functionName: 'zkVerifyCalcCtHash',
      args: [value, FheTypes.Uint32, user, 0, BigInt(chainId)],
    });

    await walletClient.writeContract({
      ...cofhe.mocks.MockZkVerifier,
      functionName: 'insertCtHash',
      args: [ctHash, value],
    });

    const stored = await publicClient.readContract({
      ...cofhe.mocks.MockTaskManager,
      functionName: 'mockStorage',
      args: [ctHash],
    });

    assert.equal(stored, value);
  });

  it('MockThresholdNetwork is deployed at the expected fixed address', async () => {
    const { address } = cofhe.mocks.MockThresholdNetwork;
    assert.equal(address.toLowerCase(), MOCKS_THRESHOLD_NETWORK_ADDRESS.toLowerCase());
    assert.ok(await hasCode(publicClient, address));
  });

  it('MockThresholdNetwork is initialized with TaskManager + ACL', async () => {
    const tmFromThreshold = await publicClient.readContract({
      ...cofhe.mocks.MockThresholdNetwork,
      functionName: 'mockTaskManager',
    });
    assert.equal(tmFromThreshold.toLowerCase(), MOCKS_TASK_MANAGER_ADDRESS.toLowerCase());

    const aclFromThreshold = await publicClient.readContract({
      ...cofhe.mocks.MockThresholdNetwork,
      functionName: 'mockAcl',
    });
    const aclFromTm = await publicClient.readContract({
      ...cofhe.mocks.MockTaskManager,
      functionName: 'acl',
    });
    assert.equal(aclFromThreshold.toLowerCase(), aclFromTm.toLowerCase());
  });

  it('can redeploy mocks at the fixed addresses', async () => {
    const firstAcl = cofhe.mocks.MockACL.address;

    await cofhe.mocks.deployMocks({ mocksDeployVerbosity: '' });

    const taskManagerCode = await publicClient.getCode({ address: cofhe.mocks.MockTaskManager.address });
    const thresholdNetworkCode = await publicClient.getCode({ address: cofhe.mocks.MockThresholdNetwork.address });
    const aclFromTaskManager = await publicClient.readContract({
      ...cofhe.mocks.MockTaskManager,
      functionName: 'acl',
    });
    const taskManagerFromThreshold = await publicClient.readContract({
      ...cofhe.mocks.MockThresholdNetwork,
      functionName: 'mockTaskManager',
    });
    const aclFromThreshold = await publicClient.readContract({
      ...cofhe.mocks.MockThresholdNetwork,
      functionName: 'mockAcl',
    });

    assert.notEqual(taskManagerCode, undefined);
    assert.notEqual(thresholdNetworkCode, undefined);
    // The ACL has a fixed address too, so a redeploy puts it back in the same place
    assert.equal(aclFromTaskManager.toLowerCase(), firstAcl.toLowerCase());
    assert.ok(await hasCode(publicClient, aclFromTaskManager));
    assert.equal(taskManagerFromThreshold.toLowerCase(), MOCKS_TASK_MANAGER_ADDRESS.toLowerCase());
    assert.equal(aclFromThreshold.toLowerCase(), aclFromTaskManager.toLowerCase());
  });

  it('SimpleTest can be deployed explicitly when needed', async () => {
    const simpleTest = await viem.deployContract('SharedSimpleTest', [], {
      client: {
        public: publicClient,
        wallet: walletClient,
      },
    });
    assert.ok(simpleTest.address);
    assert.ok(await hasCode(publicClient, simpleTest.address));
  });

  it('Negative: only a role holder can call MockTaskManager admin setters', async () => {
    assert.notEqual(
      (attackerClient.account?.address ?? '').toLowerCase(),
      (walletClient.account?.address ?? '').toLowerCase()
    );

    await expectRevert(
      () =>
        attackerClient.writeContract({
          ...cofhe.mocks.MockTaskManager,
          functionName: 'setVerifierSigner',
          args: [MOCKS_ZK_VERIFIER_SIGNER_ADDRESS],
        }),
      // The real TaskManager's role check: AccessControlUnauthorizedAccount(address, bytes32)
      /AccessControlUnauthorizedAccount|0xe2517d3f/i
    );
  });

  it('Negative: MockTaskManager rejects zero addresses for setACLContract / setPlaintextsStorage', async () => {
    await expectRevert(
      () =>
        walletClient.writeContract({
          ...cofhe.mocks.MockTaskManager,
          functionName: 'setACLContract',
          args: [zeroAddress],
        }),
      /InvalidAddress|0xe6c4247b/i
    );

    await expectRevert(
      () =>
        walletClient.writeContract({
          ...cofhe.mocks.MockTaskManager,
          functionName: 'setPlaintextsStorage',
          args: [zeroAddress],
        }),
      /InvalidAddress|0xe6c4247b/i
    );
  });

  it('Negative: MockThresholdNetwork.querySealOutput reverts when sealingKey is missing', async () => {
    await expectRevert(
      () =>
        publicClient.readContract({
          ...cofhe.mocks.MockThresholdNetwork,
          functionName: 'querySealOutput',
          args: [
            0n,
            {
              issuer: zeroAddress,
              expiration: 0n,
              recipient: zeroAddress,
              revokerData: 0n,
              revokerContract: zeroAddress,
              scope: 0,
              contracts: [],
              handles: [],
              sealingKey: zeroBytes32,
              issuerSignature: '0x',
              recipientSignature: '0x',
            },
          ],
        }),
      /SealingKeyMissing|0xb78926d8/i
    );
  });
});

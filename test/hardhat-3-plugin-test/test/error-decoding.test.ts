/**
 * Ensures that the deployed mock contracts are recognized correctly by the
 * hardhat 3 EDR. This ensures error messages are decoded and stack traces are
 * populated like so:
 *
 * ```
 * Error: VM Exception while processing transaction: reverted with custom error 'PermissionInvalid_Expired()'
 *         at MockACL.withPermission (npm/@fhenixprotocol/cofhe-contracts@1.0.4/internal/host-chain/contracts/Permissioned.sol:110)
 *         at MockACL.checkACPValidity (npm/@cofhe/mock-contracts@local/contracts/MockACL.sol:317)
 * ```
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { network } from 'hardhat';

const DUMMY_SIGNER = '0x0000000000000000000000000000000000000001' as const;

describe('Error Decoding', async () => {
  const { viem, cofhe } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const walletClients = await viem.getWalletClients();
  // walletClients[0] is the owner (used during mock deployment); [1] is a non-owner.
  const [, nonOwnerWalletClient] = walletClients;

  it('readContract error message contains decoded error "PermissionInvalid_Expired"', async () => {
    const acl = cofhe.mocks.MockACL;

    const expiredPermission = {
      issuer: '0x0000000000000000000000000000000000000000' as `0x${string}`,
      expiration: 0n,
      recipient: '0x0000000000000000000000000000000000000000' as `0x${string}`,
      revokerData: 0n,
      revokerContract: '0x0000000000000000000000000000000000000000' as `0x${string}`,
      scope: 0,
      contracts: [],
      handles: [],
      sealingKey: '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
      issuerSignature: '0x' as `0x${string}`,
      recipientSignature: '0x' as `0x${string}`,
    };

    let err: any = null;
    try {
      await publicClient.readContract({
        ...acl,
        functionName: 'checkPermissionValidity',
        args: [expiredPermission],
      });
    } catch (e) {
      err = e;
    }

    assert.ok(err !== null, 'Expected the call to revert');
    assert.ok(
      err.message.includes('PermissionInvalid_Expired'),
      `Expected "PermissionInvalid_Expired" in message, but got:\n${err.message}`
    );
  });

  it('writeContract error message contains decoded error "AccessControlUnauthorizedAccount"', async () => {
    let err: any = null;
    try {
      await nonOwnerWalletClient.writeContract({
        ...cofhe.mocks.MockTaskManager,
        functionName: 'setVerifierSigner',
        args: [DUMMY_SIGNER],
      });
    } catch (e) {
      err = e;
    }

    assert.ok(err !== null, 'Expected the call to revert');
    assert.ok(
      // MockTaskManager inherits the real TaskManager's role checks
      err.message.includes('AccessControlUnauthorizedAccount'),
      `Expected "AccessControlUnauthorizedAccount" in message, but got:\n${err.message}`
    );
  });
});

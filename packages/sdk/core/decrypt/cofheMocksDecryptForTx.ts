import { type ACP, ACPUtils } from '@/acps';

import { encodePacked, keccak256 } from 'viem';
import { sign } from 'viem/accounts';
import { MockThresholdNetworkAbi } from './MockThresholdNetworkAbi.js';
import { CofheError, CofheErrorCode } from '../error.js';
import { MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY } from '../consts.js';
import { MOCKS_THRESHOLD_NETWORK_ADDRESS } from '../consts.js';
import { mapApiErrorCodeToCofheErrorCode, mockRejectionToApiErrorCode } from './apiError.js';
import { createMocksPublicClient, type MocksRequestFn } from '../mockClients.js';
import { hardhat } from 'viem/chains';
import { parseHandle } from '../handle.js';

export type DecryptForTxMocksResult = {
  ctHash: bigint | string;
  decryptedValue: bigint;
  signature: `0x${string}`;
};

export async function cofheMocksDecryptForTx(
  ctHash: bigint | string,
  acp: ACP | null,
  _mocksRequestFn: MocksRequestFn
): Promise<DecryptForTxMocksResult> {
  let allowed: boolean;
  let error: string;
  let decryptedValue: bigint;

  const mocksPublicClient = createMocksPublicClient(_mocksRequestFn);

  // Parsed before the contract call, as the real path does in `tnDecryptV2`, so that a handle
  // that is not a number fails with the same `INVALID_ARGUMENT` on hardhat as on a real chain.
  const handle = parseHandle(ctHash);

  // With acp
  if (acp !== null) {
    const wireAcp = ACPUtils.getPublic(acp, true);
    const permissionWithBigInts = {
      ...wireAcp,
      expiration: BigInt(wireAcp.expiration),
      revokerData: BigInt(wireAcp.revokerData),
    };

    [allowed, error, decryptedValue] = await mocksPublicClient.readContract({
      address: MOCKS_THRESHOLD_NETWORK_ADDRESS,
      abi: MockThresholdNetworkAbi,
      functionName: 'decryptForTxWithACP',
      args: [handle.value, permissionWithBigInts],
    });
  } else {
    // Without acp (global allowance)
    [allowed, error, decryptedValue] = await mocksPublicClient.readContract({
      address: MOCKS_THRESHOLD_NETWORK_ADDRESS,
      abi: MockThresholdNetworkAbi,
      functionName: 'decryptForTxWithoutACP',
      args: [handle.value],
    });
  }

  if (error != '' || allowed == false) {
    const apiErrorCode = mockRejectionToApiErrorCode(error || 'NotAllowed', acp !== null);
    throw new CofheError({
      code: mapApiErrorCodeToCofheErrorCode(apiErrorCode, CofheErrorCode.DecryptFailed),
      apiErrorCode,
      message: `mocks decryptForTx call failed: ${error || 'ACL Access Denied (NotAllowed)'}`,
    });
  }

  // decryptForTx returns plaintext directly (no sealing/unsealing needed)
  // Generate a mock threshold network signature using the same payload format
  // that TaskManager expects in production and in mocks.
  const chainId = hardhat.id;
  const packed = encodePacked(
    ['uint256', 'uint32', 'uint64', 'uint256'],
    [decryptedValue, handle.utype, BigInt(chainId), handle.value]
  );
  const messageHash = keccak256(packed);

  // Raw digest signature (no EIP-191 prefix). Must verify against OpenZeppelin ECDSA.recover(messageHash, signature).
  const signature = await sign({
    hash: messageHash,
    privateKey: MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY,
    to: 'hex',
  });

  return {
    ctHash,
    decryptedValue,
    signature,
  };
}

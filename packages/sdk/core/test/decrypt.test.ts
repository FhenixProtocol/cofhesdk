import { STAGING_TESTS, stagingViemChain } from './stagingRedirect';
import { FheTypes, verifyDecryptResult, getTaskManagerAddress } from '@/core';
import { createCofheConfigBase } from '../config.js';
import { getChainById, stagingCofhe } from '@/chains';
import {
  TEST_PRIVATE_KEY,
  PRIMARY_TEST_CHAIN,
  getSimpleTestValues,
  getStagingSimpleTestValues,
} from '@cofhe/test-setup';

import { acps } from '../acps.js';
import { CofheErrorCode } from '../error.js';
import { DecryptForTxBuilder } from '../decrypt/decryptForTxBuilder.js';
import { DecryptForViewBuilder } from '../decrypt/decryptForViewBuilder.js';

import { describe, it, expect, beforeAll } from 'vitest';
import type { Chain, PublicClient } from 'viem';
import { createPublicClient, createWalletClient, http, parseAbi } from 'viem';
import type { WalletClientWithAccount } from '../utils';
import { privateKeyToAccount } from 'viem/accounts';
import { arbitrumSepolia, baseSepolia, sepolia } from 'viem/chains';

// Live-chain suite: needs the funded TEST_PRIVATE_KEY (signs decrypt requests for the values that
// `pnpm test:setup` stored in SimpleTest as this account). Without it — fork PRs, where secrets are
// unavailable — the suite skips; CI runs it separately with the key (test-live job, which reads
// the record the test-setup job left).
const LIVE_TESTS = Boolean(TEST_PRIVATE_KEY);
const DEFAULT_TEST_PRIVATE_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const account = privateKeyToAccount(TEST_PRIVATE_KEY || DEFAULT_TEST_PRIVATE_KEY);

const TEST_CHAIN_ID = STAGING_TESTS ? stagingViemChain.id : PRIMARY_TEST_CHAIN;

const VIEM_CHAINS: Record<number, Chain> = {
  421614: arbitrumSepolia,
  84532: baseSepolia,
  11155111: sepolia,
};

describe.skipIf(!LIVE_TESTS)('Core – Decrypt Tests', () => {
  let publicClient: PublicClient;
  let walletClient: WalletClientWithAccount;
  let config: ReturnType<typeof createCofheConfigBase>;

  let privateCtHash: `0x${string}`;
  let privateValue: bigint;

  let publicCtHash: `0x${string}`;
  let publicValue: bigint;

  beforeAll(() => {
    const chainId = TEST_CHAIN_ID;
    const values = STAGING_TESTS ? getStagingSimpleTestValues() : getSimpleTestValues(chainId);
    if (!values) {
      throw new Error(
        `No SimpleTest values stored for chain ${chainId} in this checkout. Run \`pnpm test:setup\` first.`
      );
    }
    if (values.account.toLowerCase() !== account.address.toLowerCase()) {
      throw new Error(
        `SimpleTest values for chain ${chainId} were stored by ${values.account}, not by ${account.address}. Run \`pnpm test:setup\` with this key.`
      );
    }

    const viemChain = STAGING_TESTS ? stagingViemChain : VIEM_CHAINS[chainId];
    if (!viemChain) throw new Error(`No viem chain mapping for chain ${chainId}`);

    const cofheChain = STAGING_TESTS ? stagingCofhe : getChainById(chainId);
    if (!cofheChain) throw new Error(`No cofhe chain config for chain ${chainId}`);

    config = createCofheConfigBase({ supportedChains: [cofheChain] });

    // Pinned by setup when it stored them. The fixture is shared and other suites overwrite it, but a
    // handle stays decryptable after the contract moves on.
    privateCtHash = values.privateValue.ctHash as `0x${string}`;
    privateValue = BigInt(values.privateValue.value);
    publicCtHash = values.publicValue.ctHash as `0x${string}`;
    publicValue = BigInt(values.publicValue.value);

    publicClient = createPublicClient({ chain: viemChain, transport: http() });
    walletClient = createWalletClient({ chain: viemChain, transport: http(), account });
  });

  function txBuilder(ctHash: `0x${string}`) {
    return new DecryptForTxBuilder({
      config,
      chainId: TEST_CHAIN_ID,
      account: account.address,
      ctHash,
      _mocksRequestFn: undefined,
    });
  }

  function viewBuilder(ctHash: `0x${string}`, utype: FheTypes) {
    return new DecryptForViewBuilder({
      config,
      chainId: TEST_CHAIN_ID,
      account: account.address,
      ctHash,
      utype,
      _mocksRequestFn: undefined,
    });
  }

  async function createACP() {
    return acps.createSelf({ issuer: account.address, name: 'Decrypt Test ACP' }, publicClient, walletClient);
  }

  // ---------------------------------------------------------------------------
  // decryptForTx – publicly decryptable handles only
  // ---------------------------------------------------------------------------

  describe('decryptForTx', () => {
    it('should decrypt a publicly allowed ciphertext', async () => {
      const result = await txBuilder(publicCtHash).execute();

      expect(BigInt(result.ctHash)).toBe(BigInt(publicCtHash));
      expect(result.decryptedValue).toBe(publicValue);
      expect(result.signature).toMatch(/^0x[0-9a-fA-F]+$/);
    }, 180000);

    it('should refuse a ciphertext that is not publicly allowed', async () => {
      await expect(txBuilder(privateCtHash).execute()).rejects.toMatchObject({
        code: CofheErrorCode.NotPubliclyAllowed,
      });
    }, 180000);

    it('should refuse it the same way when the owner passes an ACP to the deprecated withACP()', async () => {
      const acp = await createACP();

      await expect(txBuilder(privateCtHash).withACP(acp).execute()).rejects.toMatchObject({
        code: CofheErrorCode.NotPubliclyAllowed,
      });
    }, 180000);
  });

  // ---------------------------------------------------------------------------
  // verifyDecryptResult
  // ---------------------------------------------------------------------------

  describe('verifyDecryptResult', () => {
    it('should verify a valid decrypt result', async () => {
      const decryptResult = await txBuilder(publicCtHash).execute();

      const isValid = await verifyDecryptResult(
        decryptResult.ctHash,
        publicValue,
        decryptResult.signature,
        publicClient
      );
      expect(isValid).toBe(true);
    }, 180000);

    it('should return false for invalid inputs', async () => {
      const decryptResult = await txBuilder(publicCtHash).execute();

      expect(
        await verifyDecryptResult(decryptResult.ctHash, publicValue + 1n, decryptResult.signature, publicClient)
      ).toBe(false);
    }, 180000);
  });

  // ---------------------------------------------------------------------------
  // decryptForView
  // ---------------------------------------------------------------------------

  describe('decryptForView', () => {
    it('should return the plaintext value', async () => {
      await createACP();

      const result = await viewBuilder(privateCtHash, FheTypes.Uint32).execute();
      expect(result).toBe(privateValue);
    }, 180000);
  });

  describe('verifyDecryptResult', () => {
    it('should correctly verify a valid decrypt result', async () => {
      const acp = await createACP();

      const decryptResult = await txBuilder(privateCtHash).withACP(acp).execute();

      const isValid = await verifyDecryptResult(
        decryptResult.ctHash,
        privateValue,
        decryptResult.signature,
        publicClient
      );
      expect(isValid).toBe(true);
    }, 180000);

    it('should verify identically to the on-chain TaskManager contract', async () => {
      const acp = await createACP();
      const decryptResult = await txBuilder(privateCtHash).withACP(acp).execute();

      const samples = [
        {
          shouldBe: true,
          handle: BigInt(decryptResult.ctHash),
          cleartext: decryptResult.decryptedValue,
          signature: decryptResult.signature,
        },
        {
          shouldBe: false,
          handle: BigInt(decryptResult.ctHash),
          cleartext: decryptResult.decryptedValue + 1n,
          signature: decryptResult.signature,
        },
        {
          shouldBe: false,
          handle: BigInt(decryptResult.ctHash) + 1n,
          cleartext: decryptResult.decryptedValue,
          signature: decryptResult.signature,
        },
        {
          shouldBe: false,
          handle: BigInt(decryptResult.ctHash),
          cleartext: decryptResult.decryptedValue,
          signature: `${decryptResult.signature}00`,
        },
      ] as const;

      const taskManagerAddress = await getTaskManagerAddress(publicClient);

      for (const sample of samples) {
        const sdkResult = await verifyDecryptResult(sample.handle, sample.cleartext, sample.signature, publicClient);

        const verifyDecryptResultSafeAbi = parseAbi([
          'function verifyDecryptResultSafe(uint256 ctHash, uint256 cleartext, bytes signature) view returns (bool)',
        ]);
        const tmResult = await publicClient.readContract({
          address: taskManagerAddress,
          abi: verifyDecryptResultSafeAbi,
          functionName: 'verifyDecryptResultSafe',
          args: [sample.handle, sample.cleartext, sample.signature],
        });

        expect(sdkResult).to.equal(tmResult);
        expect(sdkResult).to.equal(sample.shouldBe);
      }
    });
  });
});

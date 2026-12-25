import {
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  ExecutionRevertedError,
  HttpRequestError,
  RpcRequestError,
} from 'viem';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { ACP_REVOKER_ABI } from '../../acps/registry.js';
import { acps } from '../acps.js';
import { clearTaskManagerAddressCache } from '../taskManager.js';

type ScopeOpts = {
  issuer?: string;
  expiration?: number;
  revokerData?: number;
  revokerContract?: string;
  scope?: number;
  contracts?: string[];
  handles?: bigint[];
};
const opts = (o: ScopeOpts): ScopeOpts => o;

const CHAIN = 31337;
const ISSUER = '0x00000000000000000000000000000000000000ee' as `0x${string}`;
const REVOKER = '0x00000000000000000000000000000000000000aa' as `0x${string}`;
const ACL_REVOKER = '0x00000000000000000000000000000000000000cc' as `0x${string}`;
const CONTRACT_A = '0x00000000000000000000000000000000000000bb' as `0x${string}`;
const ACL = '0x00000000000000000000000000000000000000dd' as `0x${string}`;
const TM = '0x0000000000000000000000000000000000005000' as `0x${string}`;

const acpConfig = {
  defaultRevoker: { [CHAIN]: REVOKER },
  defaultContractScopes: { [CHAIN]: [CONTRACT_A] },
};

describe('applyACPDefaults', () => {
  beforeEach(() => {
    acps.clearAclServedAddresses();
    clearTaskManagerAddressCache();
  });

  it('uses the exact chain block timestamp for an ACL-served revoker', async () => {
    const latestBlockTimestamp = 1_700_000_000;
    const publicClient = {
      readContract: vi.fn(({ functionName }: { functionName: string }) => {
        if (functionName === 'getTm') return Promise.resolve(TM);
        if (functionName === 'acl') return Promise.resolve(ACL);
        if (functionName === 'defaultRevokerContract') return Promise.resolve(ACL_REVOKER);
        return Promise.reject(new Error(`unexpected ACL read: ${functionName}`));
      }),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(opts({}), undefined, publicClient, CHAIN);

    expect(publicClient.getBlock).toHaveBeenCalledWith();
    expect(result.revokerContract).toBe(ACL_REVOKER);
    expect(result.revokerData).toBe(latestBlockTimestamp);
  });

  it('prefers configured revoker over ACL but still uses the latest block timestamp', async () => {
    const latestBlockTimestamp = 1_700_000_001;
    const publicClient = {
      readContract: vi.fn(({ functionName }: { functionName: string }) => {
        if (functionName === 'getTm') return Promise.resolve(TM);
        if (functionName === 'acl') return Promise.resolve(ACL);
        if (functionName === 'defaultRevokerContract') return Promise.resolve(ACL_REVOKER);
        return Promise.reject(new Error(`unexpected ACL read: ${functionName}`));
      }),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(opts({}), acpConfig, publicClient, CHAIN);

    expect(publicClient.readContract).not.toHaveBeenCalled();
    expect(publicClient.getBlock).toHaveBeenCalledWith();
    expect(result.revokerContract).toBe(REVOKER);
    expect(result.revokerData).toBe(latestBlockTimestamp);
  });

  it('avoids getBlock for explicit revoker options', async () => {
    const publicClient = {
      readContract: vi.fn(),
      getBlock: vi.fn(),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(
      opts({ revokerData: 42, revokerContract: CONTRACT_A }),
      acpConfig,
      publicClient,
      CHAIN
    );

    expect(publicClient.readContract).not.toHaveBeenCalled();
    expect(publicClient.getBlock).not.toHaveBeenCalled();
    expect(result).toMatchObject({ revokerData: 42, revokerContract: CONTRACT_A });
  });

  it('avoids getBlock when neither config nor ACL provide a revoker', async () => {
    const publicClient = {
      readContract: vi.fn().mockRejectedValue(new Error('no ACL deployment')),
      getBlock: vi.fn(),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(opts({}), undefined, publicClient, CHAIN);

    expect(publicClient.getBlock).not.toHaveBeenCalled();
    expect(result).toEqual({});
  });

  it('rejects a block timestamp outside JavaScript safe integer range', async () => {
    const publicClient = {
      readContract: vi.fn(({ functionName }: { functionName: string }) => {
        if (functionName === 'getTm') return Promise.resolve(TM);
        if (functionName === 'acl') return Promise.resolve(ACL);
        if (functionName === 'defaultRevokerContract') return Promise.resolve(ACL_REVOKER);
        return Promise.reject(new Error(`unexpected ACL read: ${functionName}`));
      }),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(Number.MAX_SAFE_INTEGER) + 1n }),
    } as any;

    await expect(acps.applyACPDefaultsFromChain(opts({}), undefined, publicClient, CHAIN)).rejects.toThrow(
      /ACP defaults cannot represent the chain block timestamp .* as a safe integer/
    );
  });

  it('sets the expiration that many seconds after the block it reads for the revoker', async () => {
    const latestBlockTimestamp = 1_700_000_002;
    const publicClient = {
      readContract: vi.fn(),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(opts({}), acpConfig, publicClient, CHAIN, 3600);

    expect(publicClient.getBlock).toHaveBeenCalledTimes(1);
    expect(result.expiration).toBe(latestBlockTimestamp + 3600);
    expect(result.revokerData).toBe(latestBlockTimestamp);
  });

  it('reads the block for the expiration when no revoker is injected', async () => {
    const result = await acps.applyACPDefaultsFromChain(opts({}), undefined, noAclClient(), CHAIN, 3600);
    expect(result).toEqual({ expiration: 1_700_000_000 + 3600 });
  });

  it('keeps an explicit expiration and avoids getBlock when nothing else needs it', async () => {
    const publicClient = {
      readContract: vi.fn(),
      getBlock: vi.fn(),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(
      opts({ expiration: 42, revokerData: 42, revokerContract: CONTRACT_A }),
      acpConfig,
      publicClient,
      CHAIN,
      3600
    );

    expect(publicClient.getBlock).not.toHaveBeenCalled();
    expect(result.expiration).toBe(42);
  });

  it('injects default contract scopes when no scope options given', async () => {
    const result = await acps.applyACPDefaultsFromChain(opts({}), acpConfig, noAclClient(), CHAIN);
    expect(result.contracts).toEqual([CONTRACT_A]);
  });

  it('does not inject scopes when the caller provides any scope option (incl. explicit scope)', async () => {
    const apply = (o: ScopeOpts) => acps.applyACPDefaultsFromChain(o, acpConfig, noAclClient(), CHAIN);
    expect((await apply(opts({ scope: 0 }))).contracts).toBeUndefined();
    expect((await apply(opts({ handles: [1n] }))).contracts).toBeUndefined();
    expect((await apply(opts({ contracts: [] }))).contracts).toEqual([]);
  });

  it('no-op for chains without defaults and for missing config', async () => {
    expect(await acps.applyACPDefaultsFromChain(opts({}), acpConfig, noAclClient(), 999)).toEqual({});
    expect(await acps.applyACPDefaultsFromChain(opts({}), undefined, noAclClient(), CHAIN)).toEqual({});
  });

  it('waits for a block past revokeAllAt when created in the same block as revokeAllExisting', async () => {
    vi.useFakeTimers();
    try {
      const latestBlockTimestamp = 1_700_000_000;
      // Same block as revokeAllExisting, then the next block two seconds later.
      const getBlock = vi
        .fn()
        .mockResolvedValueOnce({ timestamp: BigInt(latestBlockTimestamp) })
        .mockResolvedValueOnce({ timestamp: BigInt(latestBlockTimestamp) })
        .mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp + 2) });
      const publicClient = {
        readContract: vi.fn(({ functionName }: { functionName: string }) => {
          if (functionName === 'revokeAllAt') return Promise.resolve(BigInt(latestBlockTimestamp));
          return Promise.reject(new Error(`unexpected read: ${functionName}`));
        }),
        getBlock,
      } as any;

      const pending = acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN);
      await vi.advanceTimersByTimeAsync(5_000);
      const result = await pending;

      expect(result.revokerContract).toBe(REVOKER);
      // Not revokeAllAt + 1 while that second is still in the future: the chain's own timestamp.
      expect(result.revokerData).toBe(latestBlockTimestamp + 2);
      expect(getBlock.mock.calls.length).toBeGreaterThanOrEqual(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the latest block timestamp when revokeAllAt is strictly in the past', async () => {
    const latestBlockTimestamp = 1_700_000_005;
    const publicClient = {
      readContract: vi.fn(({ functionName }: { functionName: string }) => {
        if (functionName === 'revokeAllAt') return Promise.resolve(1_700_000_000n);
        return Promise.reject(new Error(`unexpected read: ${functionName}`));
      }),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN);

    expect(result.revokerData).toBe(latestBlockTimestamp);
  });

  it('waits until the chain passes revokeAllAt when a lagging RPC returns an older block', async () => {
    vi.useFakeTimers();
    try {
      const latestBlockTimestamp = 1_700_000_000;
      const getBlock = vi
        .fn()
        .mockResolvedValueOnce({ timestamp: BigInt(latestBlockTimestamp) })
        .mockResolvedValueOnce({ timestamp: 1_700_000_002n })
        .mockResolvedValue({ timestamp: 1_700_000_004n });
      const publicClient = {
        readContract: vi.fn(({ functionName }: { functionName: string }) => {
          if (functionName === 'revokeAllAt') return Promise.resolve(1_700_000_002n);
          return Promise.reject(new Error(`unexpected read: ${functionName}`));
        }),
        getBlock,
      } as any;

      const pending = acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN);
      await vi.advanceTimersByTimeAsync(5_000);
      const result = await pending;

      expect(result.revokerData).toBe(1_700_000_004);
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to the latest block timestamp if a custom revoker reverts on revokeAllAt', async () => {
    const latestBlockTimestamp = 1_700_000_000;
    const publicClient = {
      readContract: vi.fn().mockRejectedValue(
        new ContractFunctionRevertedError({
          abi: ACP_REVOKER_ABI,
          functionName: 'revokeAllAt',
          data: '0x',
        })
      ),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN);

    expect(result.revokerContract).toBe(REVOKER);
    expect(result.revokerData).toBe(latestBlockTimestamp);
  });

  it('falls back to the latest block timestamp if a custom revoker returns empty data for revokeAllAt', async () => {
    const latestBlockTimestamp = 1_700_000_000;
    const publicClient = {
      readContract: vi.fn().mockRejectedValue(new ContractFunctionZeroDataError({ functionName: 'revokeAllAt' })),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN);

    expect(result.revokerContract).toBe(REVOKER);
    expect(result.revokerData).toBe(latestBlockTimestamp);
  });

  it('rethrows transient RPC errors when reading revokeAllAt instead of silently falling back', async () => {
    const latestBlockTimestamp = 1_700_000_000;
    const rpcError = new HttpRequestError({ url: 'http://rpc', status: 429 });
    const publicClient = {
      readContract: vi.fn().mockRejectedValue(rpcError),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    await expect(
      acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN)
    ).rejects.toThrow(rpcError);
  });

  it('falls back when a custom revoker fails with ExecutionRevertedError or unnormalized provider revert', async () => {
    const latestBlockTimestamp = 1_700_000_000;
    const errors = [
      new ExecutionRevertedError({ message: 'execution reverted' }),
      Object.assign(new Error('execution reverted'), { code: 'CALL_EXCEPTION' }),
      Object.assign(new Error('could not decode result data (value="0x", info={})'), {
        code: 'BAD_DATA',
        value: '0x',
      }),
      new Error('VM Exception while processing transaction: reverted without a reason string'),
    ];

    for (const err of errors) {
      const publicClient = {
        readContract: vi.fn().mockRejectedValue(err),
        getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
      } as any;

      const result = await acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN);

      expect(result.revokerContract).toBe(REVOKER);
      expect(result.revokerData).toBe(latestBlockTimestamp);
    }
  });

  it('falls back without throwing when a custom revoker reverts with unrecognized custom error bytes', async () => {
    const latestBlockTimestamp = 1_700_000_000;
    const unknownCustomError = Object.assign(new Error('Contract call failed'), {
      details:
        'Error: VM Exception while processing transaction: reverted with an unrecognized custom error (return data: 0xdeadbeef)',
    });
    const publicClient = {
      readContract: vi.fn().mockRejectedValue(unknownCustomError),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    const result = await acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN);

    expect(result.revokerContract).toBe(REVOKER);
    expect(result.revokerData).toBe(latestBlockTimestamp);
  });

  it('rethrows generic decode and provider failures instead of treating them as a missing revoker method', async () => {
    const latestBlockTimestamp = 1_700_000_000;
    const errors = [
      Object.assign(new Error('could not decode result data (value="0x1234", info={})'), {
        code: 'BAD_DATA',
        value: '0x1234',
      }),
      Object.assign(new Error('missing revert data'), { code: 'CALL_EXCEPTION' }),
      new Error('could not decode result data'),
    ];

    for (const err of errors) {
      const publicClient = {
        readContract: vi.fn().mockRejectedValue(err),
        getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
      } as any;

      await expect(
        acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN)
      ).rejects.toThrow(err);
    }
  });

  it('rethrows non-revert RpcRequestError when reading revokeAllAt', async () => {
    const latestBlockTimestamp = 1_700_000_000;
    const rpcError = new RpcRequestError({
      body: { method: 'eth_call' },
      error: { code: -32005, message: 'rate limit exceeded' },
      url: 'http://rpc',
    });
    const publicClient = {
      readContract: vi.fn().mockRejectedValue(rpcError),
      getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
    } as any;

    await expect(
      acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN)
    ).rejects.toThrow(rpcError);
  });

  it('fails loudly when the chain does not advance past revokeAllAt before the timeout', async () => {
    vi.useFakeTimers();
    try {
      const latestBlockTimestamp = 1_700_000_000;
      const publicClient = {
        readContract: vi.fn(({ functionName }: { functionName: string }) => {
          if (functionName === 'revokeAllAt') return Promise.resolve(BigInt(latestBlockTimestamp));
          return Promise.reject(new Error(`unexpected read: ${functionName}`));
        }),
        getBlock: vi.fn().mockResolvedValue({ timestamp: BigInt(latestBlockTimestamp) }),
      } as any;

      const pending = acps.applyACPDefaultsFromChain(opts({ issuer: ISSUER }), acpConfig, publicClient, CHAIN);
      const assertion = expect(pending).rejects.toThrow(
        /timed out waiting for a block timestamp after revokeAllAt 1700000000/
      );
      await vi.advanceTimersByTimeAsync(130_000);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});

/** A chain with no ACL deployment: the ACL lookup serves no revoker. */
function noAclClient() {
  return {
    readContract: vi.fn().mockRejectedValue(new Error('no ACL deployment')),
    getBlock: vi.fn().mockResolvedValue({ timestamp: 1_700_000_000n }),
  } as any;
}

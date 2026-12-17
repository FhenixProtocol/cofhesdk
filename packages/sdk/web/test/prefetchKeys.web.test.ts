import { STAGING_TESTS } from '../../core/test/stagingRedirect';
import { arbSepolia as cofheArbSepolia, stagingCofhe } from '@/chains';
import { type IStorage } from '@/core';

import { describe, it, expect, afterAll, vi } from 'vitest';
import { createCofheClient, createCofheConfig, terminateWorker } from '../index.js';

// `client.prefetchKeys()` with the real proving worker: the worker gets the keys and keeps them in
// its own store, and the page neither downloads nor stores them. No wallet and no encrypt is
// involved, so nothing is sent to the verifier.
//
// The tests share the worker's store and depend on their order.

const testCofheChain = STAGING_TESTS ? stagingCofhe : cofheArbSepolia;

/** A page-side key storage that only lives in memory, and records what is written to it. */
function recordingStorage() {
  const items = new Map<string, unknown>();
  const storage: IStorage = {
    getItem: async (name) => items.get(name) ?? null,
    setItem: vi.fn(async (name, value) => void items.set(name, value)),
    removeItem: async (name) => void items.delete(name),
  };
  return storage as IStorage & { setItem: ReturnType<typeof vi.fn> };
}

const isKeyDownload = (input: unknown) =>
  /GetNetworkPublicKey|GetCrs/.test(String((input as { url?: string })?.url ?? input));

describe('@cofhe/sdk/web - prefetchKeys', () => {
  afterAll(() => terminateWorker());

  it('has the worker get the keys before any connect, and keeps them off the page', async () => {
    const pageStorage = recordingStorage();
    const pageFetch = vi.spyOn(globalThis, 'fetch');

    const client = createCofheClient(
      createCofheConfig({ supportedChains: [testCofheChain], fheKeyStorage: pageStorage })
    );
    expect(client.connected).toBe(false);

    const result = await client.prefetchKeys({ chainId: testCofheChain.id });

    // Whether they were downloaded depends on what the worker's store already held.
    expect(result).toEqual({
      fheKeyFetchedFromCoFHE: expect.any(Boolean),
      crsFetchedFromCoFHE: expect.any(Boolean),
    });
    // Neither downloaded by the page nor stored by it: the worker did both.
    expect(pageFetch.mock.calls.filter(([input]) => isKeyDownload(input))).toEqual([]);
    expect(pageStorage.setItem).not.toHaveBeenCalled();
    pageFetch.mockRestore();
  }, 120000);

  it('finds the keys stored the next time, also from a new client', async () => {
    const client = createCofheClient(
      createCofheConfig({ supportedChains: [testCofheChain], fheKeyStorage: recordingStorage() })
    );

    const result = await client.prefetchKeys({ chainId: testCofheChain.id });

    expect(result).toEqual({ fheKeyFetchedFromCoFHE: false, crsFetchedFromCoFHE: false });
  }, 120000);
});

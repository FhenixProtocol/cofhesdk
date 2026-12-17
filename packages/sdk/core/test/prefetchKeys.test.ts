import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { hardhat } from 'viem/chains';
import { createCofheClientBase } from '../client.js';
import { createCofheConfigBase, type CofheInputConfig } from '../config.js';
import { CofheErrorCode } from '../error.js';
import { type MainThreadProving, type WorkerProving } from '../encrypt/provingPaths.js';
import { type ProvingWorker } from '../encrypt/zkPackProveVerify.js';
import { Encryptable } from '../types.js';

const CHAIN_ID = 1;
const OTHER_CHAIN_ID = 2;
const CO_FHE_URL = 'http://localhost:3001';
// Longer than the minimum length a downloaded FHE key must have.
const FHE_KEY = '0x' + 'ab'.repeat(8_000);
const CRS = '0x' + 'cd'.repeat(64);

const chain = (id: number) => ({
  id,
  name: `Mock Chain ${id}`,
  network: 'Mock Network',
  coFheUrl: CO_FHE_URL,
  thresholdNetworkUrl: CO_FHE_URL,
  environment: 'TESTNET' as const,
  verifierUrl: CO_FHE_URL,
});

/** The main-thread path's parts, as spies. Deserializers accept any key. */
const mainThreadParts = () => ({
  initTfhe: vi.fn(async () => true),
  tfhePublicKeyDeserializer: vi.fn(),
  compactPkeCrsDeserializer: vi.fn(),
  zkBuilderAndCrsGenerator: vi.fn(),
});

/** A proving worker in which every step succeeds, unless a step is replaced. */
const mockProvingWorker = (replace: Partial<ProvingWorker> = {}) => ({
  initTfhe: vi.fn(replace.initTfhe ?? (async () => ({ tfheInitializationExecuted: true }))),
  fetchKeys: vi.fn(replace.fetchKeys ?? (async () => ({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true }))),
  prove: vi.fn(replace.prove ?? (async () => new Uint8Array())),
});

const createClient = (params: {
  mainThread?: MainThreadProving;
  worker?: WorkerProving;
  config?: Partial<CofheInputConfig>;
}) =>
  createCofheClientBase({
    config: createCofheConfigBase({ supportedChains: [chain(CHAIN_ID), chain(OTHER_CHAIN_ID)], ...params.config }),
    proving: { mainThread: params.mainThread ?? mainThreadParts(), worker: params.worker },
  });

describe('client.prefetchKeys', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  /** The key downloads made so far, as the endpoint each one hit. */
  const keyDownloads = () =>
    fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => /GetNetworkPublicKey|GetCrs/.test(url))
      .map((url) => url.replace(`${CO_FHE_URL}/`, ''))
      .sort();

  beforeEach(() => {
    fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (String(url).endsWith('/GetCrs') ? { crs: CRS } : { publicKey: FHE_KEY }),
    }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('on the calling thread', () => {
    it('starts TFHE, downloads both keys and says so', async () => {
      const mainThread = mainThreadParts();
      const client = createClient({ mainThread });

      const result = await client.prefetchKeys({ chainId: CHAIN_ID });

      expect(result).toEqual({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true });
      expect(mainThread.initTfhe).toHaveBeenCalledTimes(1);
      expect(keyDownloads()).toEqual(['GetCrs', 'GetNetworkPublicKey']);
      // Getting keys ready takes no input: nothing is packed or proven.
      expect(mainThread.zkBuilderAndCrsGenerator).not.toHaveBeenCalled();
    });

    it('downloads nothing the second time', async () => {
      const client = createClient({});

      await client.prefetchKeys({ chainId: CHAIN_ID });
      const second = await client.prefetchKeys({ chainId: CHAIN_ID });

      expect(second).toEqual({ fheKeyFetchedFromCoFHE: false, crsFetchedFromCoFHE: false });
      expect(keyDownloads()).toEqual(['GetCrs', 'GetNetworkPublicKey']);
    });

    it('shares one download between calls that overlap', async () => {
      const client = createClient({});

      const [first, second] = await Promise.all([
        client.prefetchKeys({ chainId: CHAIN_ID }),
        client.prefetchKeys({ chainId: CHAIN_ID }),
      ]);

      expect(first).toEqual({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true });
      expect(second).toEqual(first);
      expect(keyDownloads()).toEqual(['GetCrs', 'GetNetworkPublicKey']);
    });

    it('keeps the keys of each chain and security zone apart', async () => {
      const client = createClient({});

      await client.prefetchKeys({ chainId: CHAIN_ID });
      const otherChain = await client.prefetchKeys({ chainId: OTHER_CHAIN_ID });
      const otherZone = await client.prefetchKeys({ chainId: CHAIN_ID, securityZone: 1 });

      expect(otherChain).toEqual({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true });
      expect(otherZone).toEqual({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true });
      const zones = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).securityZone);
      expect(zones.filter((zone) => zone === 1)).toHaveLength(2);
    });

    it('can be tried again after a failed download', async () => {
      const client = createClient({});
      fetchMock.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));

      await expect(client.prefetchKeys({ chainId: CHAIN_ID })).rejects.toMatchObject({
        code: CofheErrorCode.FetchKeysFailed,
      });

      await expect(client.prefetchKeys({ chainId: CHAIN_ID })).resolves.toEqual({
        fheKeyFetchedFromCoFHE: true,
        crsFetchedFromCoFHE: true,
      });
    });

    it('leaves the next encrypt nothing to download', async () => {
      const client = createClient({ config: { useWorkers: false } });
      await client.prefetchKeys({ chainId: CHAIN_ID });
      const downloadsAfterPrefetch = keyDownloads();

      const steps: Array<Record<string, unknown>> = [];
      await client
        .encryptInputs([Encryptable.uint8(1n)])
        .setChainId(CHAIN_ID)
        .setAccount('0x1234567890123456789012345678901234567890')
        .setConsumingContract('0xbeefbeefbeefbeefbeefbeefbeefbeefbeefbeef')
        .onStep((step, context) => {
          if (step === 'fetchKeys' && context?.isEnd) steps.push(context);
        })
        .execute()
        // The mocked TFHE cannot pack; the encrypt only has to get past its FetchKeys step.
        .catch(() => undefined);

      expect(steps).toEqual([expect.objectContaining({ fheKeyFetchedFromCoFHE: false, crsFetchedFromCoFHE: false })]);
      expect(keyDownloads()).toEqual(downloadsAfterPrefetch);
    });
  });

  describe('with a proving worker', () => {
    it('has the worker get the keys, and does nothing on the calling thread', async () => {
      const mainThread = mainThreadParts();
      const worker = mockProvingWorker();
      const client = createClient({ mainThread, worker: { instance: worker } });

      const result = await client.prefetchKeys({ chainId: CHAIN_ID, securityZone: 3 });

      expect(result).toEqual({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true });
      expect(worker.initTfhe).toHaveBeenCalledTimes(1);
      expect(worker.fetchKeys).toHaveBeenCalledExactlyOnceWith({
        coFheUrl: CO_FHE_URL,
        chainId: CHAIN_ID,
        securityZone: 3,
      });
      expect(worker.prove).not.toHaveBeenCalled();
      expect(mainThread.initTfhe).not.toHaveBeenCalled();
      expect(keyDownloads()).toEqual([]);
    });

    it('leaves the worker alone when workers are off', async () => {
      const mainThread = mainThreadParts();
      const worker = mockProvingWorker();
      const client = createClient({ mainThread, worker: { instance: worker }, config: { useWorkers: false } });

      await client.prefetchKeys({ chainId: CHAIN_ID });

      expect(worker.initTfhe).not.toHaveBeenCalled();
      expect(worker.fetchKeys).not.toHaveBeenCalled();
      expect(mainThread.initTfhe).toHaveBeenCalledTimes(1);
      expect(keyDownloads()).toEqual(['GetCrs', 'GetNetworkPublicKey']);
    });

    it.each([
      ['starting TFHE', { initTfhe: async () => Promise.reject(new Error('worker is gone')) }],
      ['fetching the keys', { fetchKeys: async () => Promise.reject(new Error('worker is gone')) }],
    ] as const)('gets the keys on the calling thread when the worker fails %s', async (_when, replace) => {
      const mainThread = mainThreadParts();
      const client = createClient({ mainThread, worker: { instance: mockProvingWorker(replace) } });

      const result = await client.prefetchKeys({ chainId: CHAIN_ID });

      expect(result).toEqual({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true });
      expect(mainThread.initTfhe).toHaveBeenCalledTimes(1);
      expect(keyDownloads()).toEqual(['GetCrs', 'GetNetworkPublicKey']);
    });
  });

  describe('which chain', () => {
    it('uses the connected chain when none is named', async () => {
      const worker = mockProvingWorker();
      const client = createClient({ worker: { instance: worker } });
      await client.connect(
        { getChainId: vi.fn().mockResolvedValue(OTHER_CHAIN_ID) } as any,
        { account: { address: '0x1234567890123456789012345678901234567890', type: 'json-rpc' } } as any
      );

      await client.prefetchKeys();

      expect(worker.fetchKeys).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ chainId: OTHER_CHAIN_ID }));
    });

    it('needs no connection when the chain is named', async () => {
      const client = createClient({});
      expect(client.connected).toBe(false);

      await expect(client.prefetchKeys({ chainId: CHAIN_ID })).resolves.toBeDefined();
    });

    it('rejects with CHAIN_ID_UNINITIALIZED when not connected and no chain is named', async () => {
      const mainThread = mainThreadParts();
      const client = createClient({ mainThread });

      await expect(client.prefetchKeys()).rejects.toMatchObject({ code: CofheErrorCode.ChainIdUninitialized });
      expect(mainThread.initTfhe).not.toHaveBeenCalled();
    });

    it('rejects a chain that is not configured before anything heavy starts', async () => {
      const mainThread = mainThreadParts();
      const worker = mockProvingWorker();
      const client = createClient({ mainThread, worker: { instance: worker } });

      await expect(client.prefetchKeys({ chainId: 999 })).rejects.toMatchObject({
        code: CofheErrorCode.UnsupportedChain,
      });
      expect(worker.initTfhe).not.toHaveBeenCalled();
      expect(mainThread.initTfhe).not.toHaveBeenCalled();
      expect(keyDownloads()).toEqual([]);
    });

    it('does nothing on a mocks chain, which encrypts without keys', async () => {
      const mainThread = mainThreadParts();
      const worker = mockProvingWorker();
      const client = createClient({ mainThread, worker: { instance: worker } });

      const result = await client.prefetchKeys({ chainId: hardhat.id });

      expect(result).toEqual({ fheKeyFetchedFromCoFHE: false, crsFetchedFromCoFHE: false });
      expect(worker.initTfhe).not.toHaveBeenCalled();
      expect(mainThread.initTfhe).not.toHaveBeenCalled();
      expect(keyDownloads()).toEqual([]);
    });
  });
});

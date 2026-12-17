import { hardhat } from 'viem/chains';
import { type CofheConfig, getCoFheUrlOrThrow } from '../config.js';
import { CofheError, CofheErrorCode } from '../error.js';
import { type KeysStorage } from '../keyStore.js';
import { mainThreadProvingPath, workerProvingPath, type ProvingParams, type ProvingPath } from './provingPaths.js';
import { type KeysTarget } from './zkPackProveVerify.js';

/**
 * The options of `client.prefetchKeys(...)`: which keys to get ready. Leave both out to get the
 * keys an encrypt on the connected chain uses.
 */
export type PrefetchKeysOptions = {
  /** The chain the inputs will be encrypted for. Defaults to the connected chain. */
  chainId?: number;
  /** The security zone the inputs will be encrypted for. Defaults to 0. */
  securityZone?: number;
};

/**
 * What `client.prefetchKeys(...)` resolves with: whether each key had to be downloaded. `false`
 * means it was already stored. Use it to log or measure a warm-up; nothing needs to be done with it.
 */
export type PrefetchKeysResult = {
  fheKeyFetchedFromCoFHE: boolean;
  crsFetchedFromCoFHE: boolean;
};

type PrefetchKeysParams = {
  config: CofheConfig;
  chainId: number | undefined;
  securityZone: number;
  proving: ProvingParams;
  /** Where the calling thread keeps the keys. The worker has a store of its own. */
  keysStorage: KeysStorage | undefined;
};

/** The two steps of a proving path that come before any input is needed. */
const initTfheAndFetchKeys = async (path: ProvingPath): Promise<PrefetchKeysResult> => {
  await path.initTfhe();
  return path.fetchKeys();
};

/**
 * Runs the `InitTfhe` and `FetchKeys` steps of an encrypt ahead of time, on the path an encrypt
 * would take: the worker when one is to be used, the calling thread otherwise, and the calling
 * thread as well when the worker fails. Only a proving path knows where its keys live (the worker
 * keeps them in a store of its own), which is why this goes through the paths and not through a
 * key store.
 */
export async function prefetchKeys(params: PrefetchKeysParams): Promise<PrefetchKeysResult> {
  const { config, chainId, securityZone, proving, keysStorage } = params;

  if (!chainId) {
    throw new CofheError({
      code: CofheErrorCode.ChainIdUninitialized,
      message: 'Chain ID is not set',
      hint: 'Pass { chainId } to prefetchKeys(...), or call it after client.connect() has been awaited.',
      context: { chainId },
    });
  }

  // The mocks encrypt without TFHE and without keys.
  if (chainId === hardhat.id) return { fheKeyFetchedFromCoFHE: false, crsFetchedFromCoFHE: false };

  // Resolved up front, unlike in an encrypt: a chain that is not configured fails before anything heavy starts.
  const target: KeysTarget = { coFheUrl: getCoFheUrlOrThrow(config, chainId), chainId, securityZone };

  const useWorker = config.useWorkers ?? true;
  if (useWorker && proving.worker) {
    try {
      return await initTfheAndFetchKeys(
        workerProvingPath({ items: [], target: () => target, worker: proving.worker.instance })
      );
    } catch {
      // As in an encrypt, a worker that fails is not the end: the calling thread takes over below.
    }
  }

  return initTfheAndFetchKeys(
    mainThreadProvingPath({
      items: [],
      target: () => target,
      parts: proving.mainThread,
      keysStorage,
      readWorkerStoredKeys: proving.worker?.readStoredKeys,
    })
  );
}

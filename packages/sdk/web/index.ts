// Web specific functionality only

import { createCofheClientBase } from '../core/client.js';
import { createCofheConfigBase } from '../core/config.js';
import {
  type CofheClient,
  type CofheConfig,
  type CofheInputConfig,
  type TfheThreadsSetting,
  type ProvingWorker,
  createKeysStore,
  fheTypeToString,
} from '@/core';

// Import web-specific storage (internal use only)
import { createIndexedDbStorage, createNoOpStorage, createWebStorage } from './storage.js';

// Import worker manager
import { getWorkerManager, terminateWorker, areWorkersAvailable } from './workerManager.js';
import { WORKER_KEYS_DB_NAME } from './workerProtocol.js';
import type { WorkerStoredKeysReader } from '../core/encrypt/provingPaths.js';

import { getTfheThreadPoolStatus, mainThreadProving } from './mainThreadTfhe.js';
import { hasDOM } from './const';

export { getTfheThreadPoolStatus };

/**
 * The proving worker, as the SDK core uses it. The worker runs its own TFHE and manages the keys
 * itself; this only forwards each step to it.
 *
 * Bound to the client's `tfheThreads` setting, which the worker applies when it first starts tfhe.
 */
function createProvingWorker(tfheThreads: TfheThreadsSetting): ProvingWorker {
  return {
    initTfhe: () => getWorkerManager().initTfhe(tfheThreads),
    fetchKeys: (target) => getWorkerManager().fetchKeys(target, tfheThreads),
    prove: (target, items, metadata) =>
      getWorkerManager().prove(
        target,
        // Bigints do not survive postMessage as such; the enum goes by its name.
        items.map((item) => ({
          utype: fheTypeToString(item.utype),
          data: typeof item.data === 'bigint' ? item.data.toString() : item.data,
        })),
        metadata,
        tfheThreads
      ),
  };
}

/**
 * Reads the keys the proving worker stored. For the main-thread fallback, so that it does not
 * download megabytes the browser already holds.
 */
const readWorkerStoredKeys: WorkerStoredKeysReader = async (chainId, securityZone) => {
  const store = createKeysStore(createIndexedDbStorage(WORKER_KEYS_DB_NAME));
  await store.rehydrateKeysStore();
  return { fheKey: store.getFheKey(chainId, securityZone), crs: store.getCrs(chainId, securityZone) };
};

/**
 * The first step of using the SDK in a browser: turns your settings (at least `supportedChains`) into
 * the config that `createCofheClient` takes. Keys are stored with `createWebStorage` (or nowhere, when
 * there is no DOM) unless you pass your own `fheKeyStorage`, or `null` to not persist them.
 *
 * @example
 * const config = createCofheConfig({ supportedChains: [arbSepolia] });
 * const client = createCofheClient(config);
 *
 * @param config - The CoFHE input configuration (fheKeyStorage will default to IndexedDB if not provided)
 * @returns The CoFHE configuration with web defaults applied
 */
export function createCofheConfig(config: CofheInputConfig): CofheConfig {
  return createCofheConfigBase({
    environment: 'web',
    ...config,
    fheKeyStorage:
      config.fheKeyStorage === null
        ? null
        : config.fheKeyStorage ?? (hasDOM ? createWebStorage() : createNoOpStorage()),
  });
}

/**
 * Creates the CoFHE client for the browser: the object you encrypt inputs and decrypt values with.
 * Call `client.connect(publicClient, walletClient)` before using it. TFHE is set up on the first
 * encryption, with no manual step. Proofs are generated in a Web Worker when one is available; set
 * `useWorkers: false` in the config to keep them on the main thread.
 *
 * How to encrypt the inputs of a contract call, send them and decrypt the result is shown, with
 * examples, in this package's README.md (`node_modules/@cofhe/sdk/README.md`).
 *
 * @example
 * const client = createCofheClient(createCofheConfig({ supportedChains: [arbSepolia] }));
 * await client.connect(publicClient, walletClient);
 *
 * @param config - The CoFHE configuration (use createCofheConfig to create with web defaults)
 * @returns The CoFHE client instance
 */
export function createCofheClient<TConfig extends CofheConfig>(config: TConfig): CofheClient<TConfig> {
  return createCofheClientBase({
    config,
    proving: {
      mainThread: mainThreadProving(config.tfheThreads),
      // Always provided when the Worker API exists (not in Node.js); `config.useWorkers` decides its use.
      worker: areWorkersAvailable()
        ? { instance: createProvingWorker(config.tfheThreads), readStoredKeys: readWorkerStoredKeys }
        : undefined,
    },
  });
}

export { terminateWorker };

// `createWebStorage` is the default `fheKeyStorage` of `createCofheConfig` (the shared hub, falling back
// to `createIndexedDbStorage`, the page's own IndexedDB). Exported so that an app can put its own observer
// around either (e.g. to report a storage it had to give up on) and pass the result.
export { createWebStorage, createIndexedDbStorage };
export type { OnStorageFallback, StorageOperation } from './storage.js';
export { hasDOM, createNoOpStorage };

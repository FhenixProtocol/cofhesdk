/* global indexedDB, IDBDatabase, IDBTransactionMode, IDBObjectStore, IDBRequest */
import type { IStorage } from '@/core';
import { constructClient } from 'iframe-shared-storage';
import { hasDOM } from './const';
import { createIndexedDbStorage } from './indexedDbStorage.js';

export { createIndexedDbStorage };

/**
 * The shared key storage: IndexedDB inside the `iframe-shared-storage` hub, reached through a
 * cross-origin iframe, so every Fhenix origin sees the same keys. The client throws when the
 * iframe is not ready within 30 s or a call times out.
 */
const createHubStorage = (opts = { enableLog: false }): IStorage => {
  const client = constructClient({
    iframe: {
      src: 'https://iframe-shared-storage.vercel.app/hub.html',
      messagingOptions: {
        enableLog: opts.enableLog ? 'both' : undefined,
      },

      iframeReadyTimeoutMs: 30_000, // if the iframe is not initied during this interval AND a reuqest is made, such request will throw an error
      methodCallTimeoutMs: 10_000, // if a method call is not answered during this interval, the call will throw an error
      methodCallRetries: 3, // number of retries for a method call if it times out
    },
  });

  const indexedDBKeyval = client.indexedDBKeyval;
  return {
    getItem: async (name: string) => {
      // IndexedDBKeyval returns undefined if not found, but we want null (a json-deserialized value is expected)
      return (await indexedDBKeyval.get(name)) ?? null;
    },
    setItem: async (name: string, value: any) => {
      await indexedDBKeyval.set(name, value);
    },
    removeItem: async (name: string) => {
      await indexedDBKeyval.del(name);
    },
  };
};

/**
 * The name of a storage call: `'getItem'`, `'setItem'` or `'removeItem'`. Tells an `OnStorageFallback`
 * callback which call failed.
 */
export type StorageOperation = keyof IStorage;

/**
 * The type of the `onFallback` option of `createWebStorage`. Called once, when a storage switches to
 * its fallback: which call failed, and with what. Use it to report that the shared key storage was
 * given up on.
 */
export type OnStorageFallback = (info: { operation: StorageOperation; error: unknown }) => void;

/**
 * A storage that switches to `fallback` on the first error from `primary`, for the rest of the
 * session. The failed call is retried on the fallback. Logs one warning when it switches, and
 * calls `onFallback` if given.
 */
export const withFallback = (
  primary: IStorage,
  fallback: IStorage,
  warning: string,
  onFallback?: OnStorageFallback
): IStorage => {
  let current = primary;
  const run = async <T>(operation: StorageOperation, call: (storage: IStorage) => Promise<T>): Promise<T> => {
    if (current === fallback) return call(fallback);
    try {
      return await call(primary);
    } catch (error) {
      // Calls already in flight on the primary fail too; only the first one switches and reports.
      if (current !== fallback) {
        current = fallback;
        console.warn(warning, error);
        onFallback?.({ operation, error });
      }
      return call(fallback);
    }
  };
  return {
    getItem: (name) => run('getItem', (storage) => storage.getItem(name)),
    setItem: (name, value) => run('setItem', (storage) => storage.setItem(name, value)),
    removeItem: (name) => run('removeItem', (storage) => storage.removeItem(name)),
  };
};

/**
 * Creates the default web key storage: the shared hub, and the page's own IndexedDB when the hub
 * fails (iframe blocked, hub unreachable). Keys then persist for this origin only. If that fails
 * too, the keys store keeps the keys in memory for the session.
 *
 * `createCofheConfig` already uses it. Call it yourself only to set an option, such as `onFallback`,
 * and pass the result as `fheKeyStorage`.
 *
 * Must only be called in a browser environment (requires `document` for iframe injection).
 * @returns IStorage implementation for browser environments
 */
export const createWebStorage = (opts: { enableLog?: boolean; onFallback?: OnStorageFallback } = {}): IStorage => {
  if (!hasDOM) throw new Error('createWebStorage can only be used in a browser environment');
  return withFallback(
    createHubStorage({ enableLog: opts.enableLog ?? false }),
    createIndexedDbStorage(),
    "[cofhe] The shared key storage failed; using this page's own IndexedDB for the session.",
    opts.onFallback
  );
};

/**
 * Key storage that stores nothing. The default where there is no browser storage to use: on a server,
 * during SSR. Exported so that `@cofhe/react` uses the same no-op storage there as the SDK does.
 *
 * @internal Used internally; not a supported API. Undocumented and may change in any release.
 */
export function createNoOpStorage(): IStorage {
  // TODO: consider doing something like wagmi's cookies storage for SSR - this in-memory storage will not persist across requests, but it also won't throw errors if accessed in SSR (e.g. during getServerSideProps in Next.js)
  // https://wagmi.sh/react/guides/ssr#_1-set-up-cookie-storage
  console.warn('using no-op server-side SSR storage');
  return {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  };
}

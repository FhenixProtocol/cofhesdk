import { isCofheError } from './error.js';
import { type KeysStorage } from './keyStore.js';
import { cofheRequest } from './request.js';
import { isRecord } from './utils.js';

const PUBLIC_KEY_LENGTH_MIN = 15_000;
export type FheKeyDeserializer = (buff: string) => void;

/**
 * Wraps a deserializer so that it does its work once per key: a key it has already accepted is
 * accepted again without deserializing it.
 *
 * Deserializing is the only way to validate a key, and it is synchronous and heavy (the CRS is
 * several megabytes), while the stored keys are checked on every encrypt. A platform wraps its
 * deserializers with this so that the check costs nothing after the first time.
 *
 * It remembers one string per key accepted: one per chain and security zone, and one more only
 * when a key is replaced.
 */
export const validatingOnce = (deserializer: FheKeyDeserializer): FheKeyDeserializer => {
  const accepted: string[] = [];
  return (key) => {
    if (accepted.includes(key)) return;
    deserializer(key);
    accepted.push(key);
  };
};

/** Whether `deserializer` accepts `key`: deserializing is how a key is validated. */
const isValidKey = (key: string | undefined, deserializer: FheKeyDeserializer): key is string => {
  if (key == null || key.length === 0) return false;
  try {
    deserializer(key);
    return true;
  } catch {
    return false;
  }
};

/** What differs between the FHE public key and the CRS: where it is fetched, read, kept and checked. */
type KeyKind = {
  /** How error messages name it. */
  label: string;
  endpoint: string;
  responseField: 'publicKey' | 'crs';
  /** A key shorter than this is rejected before it is deserialized. */
  minLength?: number;
  getStored: (storage: KeysStorage, chainId: number, securityZone: number) => string | undefined;
  store: (storage: KeysStorage, chainId: number, securityZone: number, key: string) => void;
};

const FHE_PUBLIC_KEY: KeyKind = {
  label: 'FHE publicKey',
  endpoint: 'GetNetworkPublicKey',
  responseField: 'publicKey',
  minLength: PUBLIC_KEY_LENGTH_MIN,
  getStored: (storage, chainId, securityZone) => storage.getFheKey(chainId, securityZone),
  store: (storage, chainId, securityZone, key) => storage.setFheKey(chainId, securityZone, key),
};

const CRS: KeyKind = {
  label: 'CRS',
  endpoint: 'GetCrs',
  responseField: 'crs',
  getStored: (storage, chainId, securityZone) => storage.getCrs(chainId, securityZone),
  store: (storage, chainId, securityZone, key) => storage.setCrs(chainId, securityZone, key),
};

const downloadKey = async (
  kind: KeyKind,
  coFheUrl: string,
  securityZone: number,
  signal: AbortSignal | undefined
): Promise<string> => {
  const { label, endpoint, responseField, minLength } = kind;

  let key: unknown;
  try {
    key = await cofheRequest(
      `${coFheUrl}/${endpoint}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ securityZone }),
      },
      { op: 'fetchKeys', signal },
      async (response) => {
        // Without this an error page is read as a key that is "missing or not a string".
        if (!response.ok) throw new Error(`CoFHE answered HTTP ${response.status}`);
        const json: unknown = await response.json();
        return isRecord(json) ? json[responseField] : undefined;
      }
    );
  } catch (err) {
    if (isCofheError(err)) throw err;
    throw new Error(`Error fetching ${label}; fetching from CoFHE failed with error ${err}`);
  }

  if (key == null || typeof key !== 'string') {
    throw new Error(`Error fetching ${label}; fetched result invalid: missing or not a string`);
  }

  if (key === '0x') {
    throw new Error(`Error fetching ${label}; provided chain is not FHE enabled / not found`);
  }

  if (minLength != null && key.length < minLength) {
    throw new Error(
      `Error fetching ${label}; got shorter than expected key length: ${key.length}. Expected length >= ${minLength}`
    );
  }

  return key;
};

// Downloads in flight, by what they fetch. Two encrypts that start together (a page that encrypts
// on load in two places) share one download of a key that is megabytes, not one each. The entry
// is removed when the download settles: this is not a cache, the keys store is.
const downloadsInFlight = new Map<string, Promise<string>>();

const downloadKeyOnce = (
  kind: KeyKind,
  coFheUrl: string,
  securityZone: number,
  signal: AbortSignal | undefined
): Promise<string> => {
  // A download that can be aborted belongs to its caller: sharing it would let one caller's abort
  // fail another caller's encrypt.
  if (signal) return downloadKey(kind, coFheUrl, securityZone, signal);

  const slot = `${coFheUrl}|${kind.endpoint}|${securityZone}`;
  let download = downloadsInFlight.get(slot);
  if (!download) {
    download = downloadKey(kind, coFheUrl, securityZone, undefined).finally(() => downloadsInFlight.delete(slot));
    downloadsInFlight.set(slot, download);
  }
  return download;
};

/**
 * One key for a chain and security zone: the stored one when it is valid, else downloaded,
 * validated and stored.
 * @returns [key, whether it was downloaded]
 */
const fetchKey = async (
  kind: KeyKind,
  coFheUrl: string,
  chainId: number,
  securityZone: number,
  deserializer: FheKeyDeserializer,
  keysStorage: KeysStorage | null | undefined,
  signal: AbortSignal | undefined
): Promise<[string, boolean]> => {
  const stored = keysStorage ? kind.getStored(keysStorage, chainId, securityZone) : undefined;
  if (isValidKey(stored, deserializer)) return [stored, false];

  const key = await downloadKeyOnce(kind, coFheUrl, securityZone, signal);

  try {
    deserializer(key);
  } catch (err) {
    throw new Error(`Error serializing ${kind.label}; ${err}`);
  }

  if (keysStorage) kind.store(keysStorage, chainId, securityZone, key);

  return [key, true];
};

/**
 * The FHE public key and the CRS for one chain and security zone, from `keysStorage` when it holds
 * valid ones and from the CoFHE server at `coFheUrl` otherwise (then stored).
 *
 * Takes the URL, not the client config. Keep this file free of any import of `config.ts`: the
 * proving worker imports it, and `config.ts` imports `zod`, which the built worker would then
 * load just to fetch keys from a URL it is handed.
 *
 * @returns [[fheKey, fheKeyFetchedFromCoFHE], [crs, crsFetchedFromCoFHE]]
 */
export const fetchKeysFromUrl = async (
  coFheUrl: string,
  chainId: number,
  securityZone: number,
  tfhePublicKeyDeserializer: FheKeyDeserializer,
  compactPkeCrsDeserializer: FheKeyDeserializer,
  keysStorage?: KeysStorage | null,
  signal?: AbortSignal
): Promise<[[string, boolean], [string, boolean]]> => {
  return await Promise.all([
    fetchKey(FHE_PUBLIC_KEY, coFheUrl, chainId, securityZone, tfhePublicKeyDeserializer, keysStorage, signal),
    fetchKey(CRS, coFheUrl, chainId, securityZone, compactPkeCrsDeserializer, keysStorage, signal),
  ]);
};

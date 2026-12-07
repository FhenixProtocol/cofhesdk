/* eslint-disable turbo/no-undeclared-env-vars */
/* eslint-disable no-undef */

import { sepolia, arbSepolia } from '@/chains';

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fetchKeysFromUrl, validatingOnce, type FheKeyDeserializer } from '../fetchKeys.js';
import { type CofheConfig, createCofheConfigBase, getCoFheUrlOrThrow } from '../config.js';
import { createKeysStore, type KeysStorage } from '../keyStore.js';

/** `fetchKeysFromUrl`, for the chain's CoFHE URL in `config`. */
const fetchKeys = async (
  config: CofheConfig,
  chainId: number,
  securityZone: number,
  tfhePublicKeyDeserializer: FheKeyDeserializer,
  compactPkeCrsDeserializer: FheKeyDeserializer,
  keysStorage?: KeysStorage | null
) =>
  fetchKeysFromUrl(
    getCoFheUrlOrThrow(config, chainId),
    chainId,
    securityZone,
    tfhePublicKeyDeserializer,
    compactPkeCrsDeserializer,
    keysStorage
  );

describe('fetchKeysFromUrl', () => {
  let config: CofheConfig;
  let mockTfhePublicKeyDeserializer: any;
  let mockCompactPkeCrsDeserializer: any;
  let keysStorage: KeysStorage;

  beforeEach(async () => {
    // Reset all mocks
    vi.clearAllMocks();

    // Setup config with real chains
    config = createCofheConfigBase({
      supportedChains: [sepolia, arbSepolia],
    });

    // Setup mock serializers
    mockTfhePublicKeyDeserializer = vi.fn();
    mockCompactPkeCrsDeserializer = vi.fn();

    // Create a fresh keysStorage instance for each test (non-persisted)
    keysStorage = createKeysStore(null);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
  });

  it('should fetch and store FHE public key and CRS for Sepolia when not cached', async () => {
    const [[fheKey, fheKeyFetchedFromCoFHE], [crs, crsFetchedFromCoFHE]] = await fetchKeys(
      config,
      sepolia.id,
      0,
      mockTfhePublicKeyDeserializer,
      mockCompactPkeCrsDeserializer,
      keysStorage
    );

    expect(fheKeyFetchedFromCoFHE).toBe(true);
    expect(crsFetchedFromCoFHE).toBe(true);

    // Verify keys were stored
    const storedFheKey = keysStorage.getFheKey(sepolia.id, 0);
    const storedCrs = keysStorage.getCrs(sepolia.id);

    expect(storedFheKey).toBeDefined();
    expect(storedCrs).toBeDefined();
    expect(mockTfhePublicKeyDeserializer).toHaveBeenCalled();
    expect(mockCompactPkeCrsDeserializer).toHaveBeenCalled();
  });

  it('should fetch and store FHE public key and CRS for Arbitrum Sepolia when not cached', async () => {
    const [[fheKey, fheKeyFetchedFromCoFHE], [crs, crsFetchedFromCoFHE]] = await fetchKeys(
      config,
      arbSepolia.id,
      0,
      mockTfhePublicKeyDeserializer,
      mockCompactPkeCrsDeserializer,
      keysStorage
    );

    expect(fheKeyFetchedFromCoFHE).toBe(true);
    expect(crsFetchedFromCoFHE).toBe(true);

    // Verify keys were stored
    const storedFheKey = keysStorage.getFheKey(arbSepolia.id, 0);
    const storedCrs = keysStorage.getCrs(arbSepolia.id);

    expect(storedFheKey).toBeDefined();
    expect(storedCrs).toBeDefined();
    expect(mockTfhePublicKeyDeserializer).toHaveBeenCalled();
    expect(mockCompactPkeCrsDeserializer).toHaveBeenCalled();
  });

  it('should not fetch FHE key if already cached', async () => {
    // Pre-populate with a cached key
    const mockCachedKey = '0x1234567890';
    keysStorage.setFheKey(sepolia.id, 0, mockCachedKey);

    const [[fheKey, fheKeyFetchedFromCoFHE], [crs, crsFetchedFromCoFHE]] = await fetchKeys(
      config,
      sepolia.id,
      0,
      mockTfhePublicKeyDeserializer,
      mockCompactPkeCrsDeserializer,
      keysStorage
    );

    expect(fheKeyFetchedFromCoFHE).toBe(false);
    expect(crsFetchedFromCoFHE).toBe(true);

    // Verify the cached key wasn't overwritten
    const retrievedKey = keysStorage.getFheKey(sepolia.id, 0);
    expect(retrievedKey).toEqual(mockCachedKey);

    // Verify CRS was still fetched
    const retrievedCrs = keysStorage.getCrs(sepolia.id);
    expect(retrievedCrs).toBeDefined();
  });

  it('should not fetch CRS if already cached', async () => {
    // Pre-populate with a cached CRS
    const mockCachedCrs = '0x2345678901';
    keysStorage.setCrs(sepolia.id, 0, mockCachedCrs);

    const [[fheKey, fheKeyFetchedFromCoFHE], [crs, crsFetchedFromCoFHE]] = await fetchKeys(
      config,
      sepolia.id,
      0,
      mockTfhePublicKeyDeserializer,
      mockCompactPkeCrsDeserializer,
      keysStorage
    );

    expect(fheKeyFetchedFromCoFHE).toBe(true);
    expect(crsFetchedFromCoFHE).toBe(false);

    // Verify the cached CRS wasn't overwritten
    const retrievedCrs = keysStorage.getCrs(sepolia.id);
    expect(retrievedCrs).toEqual(mockCachedCrs);

    // Verify FHE key was still fetched
    const retrievedKey = keysStorage.getFheKey(sepolia.id, 0);
    expect(retrievedKey).toBeDefined();
  });

  it('should not reuse a cached CRS from a different security zone', async () => {
    // The CRS is cached per security zone, so a zone 0 CRS must not satisfy zone 1. The network
    // serves zone 0 only, so the reply for zone 1 is faked here: this is a test of the cache key.
    const zone0Crs = '0x2345678901';
    const zone1Crs = '0x3456789012';
    const zone1PublicKey = '0x' + '45'.repeat(8000); // fetchKeys rejects a key shorter than 15000 characters
    keysStorage.setCrs(sepolia.id, 0, zone0Crs);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const body = String(url).endsWith('/GetCrs') ? { crs: zone1Crs } : { publicKey: zone1PublicKey };
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
    });

    const [, [crs, crsFetchedFromCoFHE]] = await fetchKeys(
      config,
      sepolia.id,
      1,
      mockTfhePublicKeyDeserializer,
      mockCompactPkeCrsDeserializer,
      keysStorage
    );

    expect(crsFetchedFromCoFHE).toBe(true);
    expect(crs).toEqual(zone1Crs);

    // The CRS was requested for zone 1, and cached under zone 1
    const crsCall = fetchSpy.mock.calls.find(([url]) => String(url).endsWith('/GetCrs'));
    expect(JSON.parse(String(crsCall?.[1]?.body))).toEqual({ securityZone: 1 });
    expect(keysStorage.getCrs(sepolia.id, 1)).toEqual(zone1Crs);

    // The zone 0 entry is untouched
    expect(keysStorage.getCrs(sepolia.id, 0)).toEqual(zone0Crs);
  });

  it('should not make any network calls if both keys are cached', async () => {
    // Pre-populate both keys
    const mockCachedKey = '0x1234567890';
    const mockCachedCrs = '0x2345678901';
    keysStorage.setFheKey(sepolia.id, 0, mockCachedKey);
    keysStorage.setCrs(sepolia.id, 0, mockCachedCrs);

    const [[fheKey, fheKeyFetchedFromCoFHE], [crs, crsFetchedFromCoFHE]] = await fetchKeys(
      config,
      sepolia.id,
      0,
      mockTfhePublicKeyDeserializer,
      mockCompactPkeCrsDeserializer,
      keysStorage
    );

    expect(fheKeyFetchedFromCoFHE).toBe(false);
    expect(crsFetchedFromCoFHE).toBe(false);

    // Verify both keys remain unchanged
    const retrievedKey = keysStorage.getFheKey(sepolia.id, 0);
    const retrievedCrs = keysStorage.getCrs(sepolia.id);

    expect(retrievedKey).toEqual(mockCachedKey);
    expect(retrievedCrs).toEqual(mockCachedCrs);
  });

  describe('with deserializers wrapped in validatingOnce, as the platforms pass them', () => {
    const fetchCachedWith = (tfhePublicKey: (key: string) => void, compactPkeCrs: (key: string) => void) => () =>
      fetchKeys(config, sepolia.id, 0, tfhePublicKey, compactPkeCrs, keysStorage);

    it('validates a cached key once, not on every call', async () => {
      keysStorage.setFheKey(sepolia.id, 0, '0x1234567890');
      keysStorage.setCrs(sepolia.id, 0, '0x2345678901');
      const fetchCached = fetchCachedWith(
        validatingOnce(mockTfhePublicKeyDeserializer),
        validatingOnce(mockCompactPkeCrsDeserializer)
      );

      await fetchCached();
      await fetchCached();
      await fetchCached();

      expect(mockTfhePublicKeyDeserializer).toHaveBeenCalledTimes(1);
      expect(mockCompactPkeCrsDeserializer).toHaveBeenCalledTimes(1);
    });

    it('validates again when the cached key changes', async () => {
      keysStorage.setFheKey(sepolia.id, 0, '0x1234567890');
      keysStorage.setCrs(sepolia.id, 0, '0x2345678901');
      const fetchCached = fetchCachedWith(
        validatingOnce(mockTfhePublicKeyDeserializer),
        validatingOnce(mockCompactPkeCrsDeserializer)
      );

      await fetchCached();
      keysStorage.setFheKey(sepolia.id, 0, '0xabcdef');
      await fetchCached();

      expect(mockTfhePublicKeyDeserializer).toHaveBeenCalledTimes(2);
      expect(mockTfhePublicKeyDeserializer).toHaveBeenLastCalledWith('0xabcdef');
      expect(mockCompactPkeCrsDeserializer).toHaveBeenCalledTimes(1);
    });

    it('does not remember a key the deserializer rejected', async () => {
      const rejecting = vi.fn(() => {
        throw new Error('bad key');
      });
      const once = validatingOnce(rejecting);

      expect(() => once('0xbad')).toThrow('bad key');
      expect(() => once('0xbad')).toThrow('bad key');
      expect(rejecting).toHaveBeenCalledTimes(2);
    });

    it('does not validate again when the app goes back to a key it accepted before', async () => {
      const deserializer = vi.fn();
      const once = validatingOnce(deserializer);

      once('0xchainA');
      once('0xchainB');
      once('0xchainA');

      expect(deserializer).toHaveBeenCalledTimes(2);
    });
  });

  it('should throw error for unsupported chain ID', async () => {
    await expect(
      fetchKeys(
        config,
        999, // Non-existent chain
        0,
        mockTfhePublicKeyDeserializer,
        mockCompactPkeCrsDeserializer,
        keysStorage
      )
    ).rejects.toThrow('Config does not support chain <999>');
  });

  it('should throw error when FHE public key serialization fails', async () => {
    mockTfhePublicKeyDeserializer.mockImplementation(() => {
      throw new Error('Serialization failed');
    });

    await expect(
      fetchKeys(config, sepolia.id, 0, mockTfhePublicKeyDeserializer, mockCompactPkeCrsDeserializer, keysStorage)
    ).rejects.toThrow('Error serializing FHE publicKey; Error: Serialization failed');
  });

  it('should throw error when CRS serialization fails', async () => {
    mockCompactPkeCrsDeserializer.mockImplementation(() => {
      throw new Error('Serialization failed');
    });

    await expect(
      fetchKeys(config, sepolia.id, 0, mockTfhePublicKeyDeserializer, mockCompactPkeCrsDeserializer, keysStorage)
    ).rejects.toThrow('Error serializing CRS; Error: Serialization failed');
  });
});

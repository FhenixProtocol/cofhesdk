// Node.js specific functionality only

import { createCofheClientBase } from '../core/client.js';
import { createCofheConfigBase } from '../core/config.js';
import {
  type CofheClient,
  type CofheConfig,
  type CofheInputConfig,
  type ZkBuilderAndCrsGenerator,
  type FheKeyDeserializer,
  TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT,
} from '@/core';
import { fromHexString } from '../core/utils.js';
import { validatingOnce } from '../core/fetchKeys.js';

// Import node-specific storage (internal use only)
import { createNodeStorage } from './storage.js';

// Import node-tfhe for Node.js
import { TfheCompactPublicKey, ProvenCompactCiphertextList, CompactPkeCrs, init_panic_hook } from 'node-tfhe';

/**
 * Internal function to initialize TFHE for Node.js
 * Called automatically on first encryption - users don't need to call this manually
 * @returns true if TFHE was initialized, false if already initialized
 */
let tfheInitialized = false;
async function initTfhe(): Promise<boolean> {
  if (tfheInitialized) return false;
  await init_panic_hook();
  tfheInitialized = true;
  return true;
}

const _deserializeTfhePublicKey = (buff: string): TfheCompactPublicKey => {
  return TfheCompactPublicKey.safe_deserialize(fromHexString(buff), TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT);
};

const _deserializeCompactPkeCrs = (buff: string): CompactPkeCrs => {
  return CompactPkeCrs.safe_deserialize(fromHexString(buff), TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT);
};

/**
 * Serializer for TFHE public keys
 * Validates that the buffer can be deserialized into a TfheCompactPublicKey (once per key)
 */
const tfhePublicKeyDeserializer: FheKeyDeserializer = validatingOnce((buff: string): void => {
  _deserializeTfhePublicKey(buff);
});

/**
 * Serializer for Compact PKE CRS
 * Validates that the buffer can be deserialized into ZkCompactPkePublicParams (once per key)
 */
const compactPkeCrsDeserializer: FheKeyDeserializer = validatingOnce((buff: string): void => {
  _deserializeCompactPkeCrs(buff);
});

/**
 * Creates a ZK builder and CRS from FHE public key and CRS buffers
 * This is used internally by the SDK to create encrypted inputs
 */
const zkBuilderAndCrsGenerator: ZkBuilderAndCrsGenerator = (fhe: string, crs: string) => {
  const fhePublicKey = _deserializeTfhePublicKey(fhe);
  const zkBuilder = ProvenCompactCiphertextList.builder(fhePublicKey);
  const zkCrs = _deserializeCompactPkeCrs(crs);

  return { zkBuilder, zkCrs };
};

/**
 * The first step of using the SDK in Node.js: turns your settings (at least `supportedChains`) into
 * the config that `createCofheClient` takes. Keys are stored on the filesystem unless you pass your own
 * `fheKeyStorage`, or `null` to not persist them.
 *
 * @example
 * const config = createCofheConfig({ supportedChains: [arbSepolia] });
 * const client = createCofheClient(config);
 *
 * @param config - The CoFHE input configuration (fheKeyStorage will default to filesystem if not provided)
 * @returns The CoFHE configuration with Node.js defaults applied
 */
export function createCofheConfig(config: CofheInputConfig): CofheConfig {
  return createCofheConfigBase({
    environment: 'node',
    ...config,
    fheKeyStorage: config.fheKeyStorage === null ? null : config.fheKeyStorage ?? createNodeStorage(),
  });
}

/**
 * Creates the CoFHE client for Node.js: the object you encrypt inputs and decrypt values with. Call
 * `client.connect(publicClient, walletClient)` before using it. TFHE is set up on the first
 * encryption, with no manual step.
 *
 * How to encrypt the inputs of a contract call, send them and decrypt the result is shown, with
 * examples, in this package's README.md (`node_modules/@cofhe/sdk/README.md`).
 *
 * @example
 * const client = createCofheClient(createCofheConfig({ supportedChains: [arbSepolia] }));
 * await client.connect(publicClient, walletClient);
 *
 * @param config - The CoFHE configuration (use createCofheConfig to create with Node.js defaults)
 * @returns The CoFHE client instance
 */
export function createCofheClient<TConfig extends CofheConfig>(config: TConfig): CofheClient<TConfig> {
  return createCofheClientBase({
    config,
    proving: {
      mainThread: { initTfhe, tfhePublicKeyDeserializer, compactPkeCrsDeserializer, zkBuilderAndCrsGenerator },
    },
  });
}

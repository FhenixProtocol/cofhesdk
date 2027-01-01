import { type CofheChain } from '@/chains';

import { z } from 'zod';
import { CofheError, CofheErrorCode } from './error.js';
import { type IStorage, type TfheThreadsSetting } from './types.js';
import { type MocksRequestFn } from './mockClients.js';

export type CofheEnvironment = 'node' | 'hardhat' | 'web' | 'react';

/**
 * The finished config: what `createCofheConfig` returns and `createCofheClient` takes, with every
 * default filled in. Use it to type a variable or a parameter that holds one.
 */
export type CofheConfig = {
  /** Environment that the SDK is running in */
  environment: 'node' | 'hardhat' | 'web' | 'react';
  /** List of supported chains */
  supportedChains: CofheChain[];
  /** How long the acps the client creates last, in seconds after the latest block. Default is 7 days */
  defaultACPExpiration: number;
  /**
   * Storage scheme for the fetched fhe keys
   * FHE keys are large, and caching prevents re-fetching them on each encryptInputs call
   * (defaults to indexedDB on web, filesystem on node)
   */
  fheKeyStorage: IStorage | null;
  /**
   * Whether to use Web Workers for ZK proof generation (web platform only)
   * When enabled, heavy WASM computation is offloaded to prevent UI freezing
   * Default: true
   */
  useWorkers: boolean;
  /**
   * How many threads tfhe's rayon pool may use for ZK proof generation
   * (web platform only; ignored on node/hardhat).
   *
   * Proving dominates the cost of `encryptInputs`, and tfhe's wasm is built with
   * rayon, so spreading it across threads is a large win — roughly 5x on an
   * 8-thread pool.
   *
   * Requires a cross-origin-isolated page (`Cross-Origin-Opener-Policy: same-origin`
   * plus `Cross-Origin-Embedder-Policy: require-corp` or `credentialless`). When the
   * page isn't isolated the pool is skipped and proving stays single-threaded, so
   * this is safe to leave on.
   *
   * `'auto'` derives the count from `navigator.hardwareConcurrency` (capped, since
   * the speedup flattens out); a number requests exactly that many; `false` keeps
   * tfhe single-threaded.
   * Default: 'auto'
   */
  tfheThreads: TfheThreadsSetting;
  /** ACP acp defaults, applied when creating acps (user options always win) */
  acp: {
    /**
     * Default revoker contract per chainId — an explicit override; when unset,
     * the address served by the chain's ACL (`defaultRevokerContract()`) is
     * used. When available, created acps are revocable by default:
     * revokerContract = this address and revokerData = acp creation
     * timestamp (interpreted by the default timestamp revoker; enables
     * revokeSingle + O(1) revokeAll).
     */
    defaultRevoker?: Record<number, `0x${string}`>;
    /**
     * Default contract scopes per chainId, injected into created acps'
     * `contracts` when the caller doesn't provide scope options.
     * Note: injecting scopes makes created acps non-global by default.
     */
    defaultContractScopes?: Record<number, `0x${string}`[]>;
    /**
     * ACPShareRegistry address per chainId — the on-chain hand-off for sharing
     * ACPs. An explicit override; when unset, the address served by the
     * chain's ACL (`shareRegistry()`) is used. client.acp.shareOnChain /
     * getIncomingShares / importFromChain throw MissingConfig when neither
     * names a registry.
     */
    sharingRegistry?: Record<number, `0x${string}`>;
    /**
     * The name of this app, e.g. 'explorer.fhenix.io'. Set, every share the client creates
     * carries the app's key (`shareAppKey(app)`, kept in the share metadata), and
     * `getIncomingShares` lists only the shares posted for this app. Unset, shares carry no
     * key and every importable share is listed.
     */
    app?: string;
  };
  /** Mocks configs */
  mocks: {
    /**
     * Simulated delay in milliseconds before a mock decrypt resolves, applied by both
     * `decryptForView` (the seal output) and `decryptForTx`.
     * Default 0ms on every platform. Around 1000ms makes a web demo feel like the real network;
     * keep it at 0 in tests.
     */
    decryptDelay: number;
    /**
     * Simulated delay(s) in milliseconds for each step of encryptInputs in mock mode.
     * A single number applies the same delay to all five steps (InitTfhe, FetchKeys, Pack, Prove, Verify).
     * A tuple of five numbers applies a per-step delay: [InitTfhe, FetchKeys, Pack, Prove, Verify].
     * Default: [100, 100, 100, 500, 500]
     */
    encryptDelay: number | [number, number, number, number, number];
  };
  _internal?: CofheInternalConfig;
};

export type CofheInternalConfig = {
  mocksRequestFn?: MocksRequestFn;
};

/**
 * Zod schema for configuration validation
 */
export const CofheConfigSchema = z.object({
  /** Environment that the SDK is running in */
  environment: z.enum(['node', 'hardhat', 'web', 'react']).optional().default('node'),
  /** List of supported chain configurations */
  supportedChains: z.array(z.custom<CofheChain>()),
  /** How long the acps the client creates last, in seconds after the latest block. Default is 7 days */
  defaultACPExpiration: z
    .number()
    .int()
    .positive()
    .optional()
    .default(60 * 60 * 24 * 7),
  /**
   * Storage method for fhe keys (defaults to indexedDB on web, filesystem on node).
   * Validated in place rather than with z.object, which would copy the methods onto a new
   * object and detach them from a class instance.
   */
  fheKeyStorage: z
    .custom<IStorage>(
      (val) =>
        typeof val === 'object' &&
        val !== null &&
        typeof (val as IStorage).getItem === 'function' &&
        typeof (val as IStorage).setItem === 'function' &&
        typeof (val as IStorage).removeItem === 'function',
      { message: 'fheKeyStorage must have getItem, setItem and removeItem functions' }
    )
    .or(z.null())
    .default(null),
  /** Whether to use Web Workers for ZK proof generation (web platform only) */
  useWorkers: z.boolean().optional().default(true),
  /** How many threads tfhe's rayon pool may use for ZK proof generation (web platform only) */
  tfheThreads: z
    .union([z.number().int().positive(), z.literal('auto'), z.literal(false)])
    .optional()
    .default('auto'),
  /** ACP acp defaults */
  acp: z
    .object({
      defaultRevoker: z.custom<Record<number, `0x${string}`>>().optional(),
      defaultContractScopes: z.custom<Record<number, `0x${string}`[]>>().optional(),
      sharingRegistry: z.custom<Record<number, `0x${string}`>>().optional(),
      app: z.string().min(1).optional(),
    })
    .strict()
    .optional()
    .default({}),
  /** Mocks configs */
  mocks: z
    .object({
      decryptDelay: z.number().optional().default(0),
      encryptDelay: z
        .union([z.number(), z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()])])
        .optional()
        .default([100, 100, 100, 500, 500]),
    })
    .strict()
    .optional()
    .default({ decryptDelay: 0, encryptDelay: [100, 100, 100, 500, 500] }),
  /** Internal configuration */
  _internal: z
    .object({
      mocksRequestFn: z.any().optional(),
    })
    .optional(),
});

/**
 * What you pass to `createCofheConfig`: `supportedChains` is required, the rest is optional. Use it to
 * type a config object that you build before the call.
 */
export type CofheInputConfig = z.input<typeof CofheConfigSchema>;

/**
 * Config keys renamed in the ACP migration, mapped to their replacements.
 *
 * Unknown keys are rejected rather than stripped: silently dropping `defaultPermitExpiration` would
 * leave the caller on the default expiration with no error, no warning, and no compiler complaint.
 */
export const RENAMED_COFHE_CONFIG_KEYS: Record<string, string> = {
  defaultPermitExpiration: 'defaultACPExpiration',
};

/**
 * Throws a migration-shaped error if any pre-ACP config key is present. Exported so that
 * `@cofhe/react` rejects its own renamed config keys the same way.
 *
 * @throws {CofheError} `INVALID_CONFIG`, naming each stale key and its replacement.
 * @internal Used internally; not a supported API. Undocumented and may change in any release.
 */
export function assertNoRenamedConfigKeys(config: object, renamedKeys: Record<string, string>, label: string): void {
  const stale = Object.keys(config).filter((key) => key in renamedKeys);
  if (stale.length === 0) return;

  const renames = stale.map((key) => `\`${key}\` is now \`${renamedKeys[key]}\``).join('; ');
  throw new CofheError({
    code: CofheErrorCode.InvalidConfig,
    message: `Invalid ${label}: ${renames}. See the v0.7.0 migration guide.`,
    hint: `Rename ${stale.map((key) => `\`${key}\` to \`${renamedKeys[key]}\``).join(', ')}.`,
    context: { renamedKeys: Object.fromEntries(stale.map((key) => [key, renamedKeys[key]])) },
  });
}

/**
 * Creates and validates a cofhe configuration (base implementation)
 *
 * Not exported from the package. `@cofhe/sdk/node` and `@cofhe/sdk/web` wrap it as
 * `createCofheConfig`.
 *
 * @param config - The configuration object to validate
 * @returns The validated configuration
 * @throws {CofheError} `INVALID_CONFIG` if the configuration is invalid
 */
export function createCofheConfigBase(config: CofheInputConfig): CofheConfig {
  assertNoRenamedConfigKeys(config, RENAMED_COFHE_CONFIG_KEYS, 'cofhe configuration');

  // .strict(): reject unknown keys instead of stripping them (`acp` and `mocks` are strict in the
  // schema too) - a stale or typo'd key is an error, not a silent no-op that leaves the caller on a
  // default they didn't ask for.
  const result = CofheConfigSchema.strict().safeParse(config);

  if (!result.success) {
    // No `cause`: CofheError appends the cause's message, and zod's is the raw issue JSON.
    throw new CofheError({
      code: CofheErrorCode.InvalidConfig,
      message: `Invalid cofhe configuration: ${z.prettifyError(result.error)}`,
      hint: 'Fix the keys listed above. Unknown keys are rejected, so check for typos and for keys renamed in a newer version.',
      context: { issues: result.error.issues },
    });
  }

  return result.data;
}

/**
 * Reads one key of a `CofheConfig`. Same as `config[key]`.
 */
export const getCofheConfigItem = <K extends keyof CofheConfig>(config: CofheConfig, key: K): CofheConfig[K] => {
  return config[key];
};

/**
 * Gets a supported chain from config by chainId, throws if not found
 * @param config - The cofhe configuration
 * @param chainId - The chain ID to look up
 * @returns The supported chain configuration
 * @throws {CofheError} If the chain is not found in the config
 */
export function getSupportedChainOrThrow(config: CofheConfig, chainId: number): CofheChain {
  const supportedChain = config.supportedChains.find((chain) => chain.id === chainId);

  if (!supportedChain) {
    throw new CofheError({
      code: CofheErrorCode.UnsupportedChain,
      message: `Config does not support chain <${chainId}>`,
      hint: 'Ensure config passed to client has been created with this chain in the config.supportedChains array.',
      context: {
        chainId,
        supportedChainIds: config.supportedChains.map((c) => c.id),
      },
    });
  }

  return supportedChain;
}

/**
 * Gets the CoFHE URL for a chain, throws if not found
 * @param config - The cofhe configuration
 * @param chainId - The chain ID to look up
 * @returns The CoFHE URL for the chain
 * @throws {CofheError} If the chain or URL is not found
 */
export function getCoFheUrlOrThrow(config: CofheConfig, chainId: number): string {
  const supportedChain = getSupportedChainOrThrow(config, chainId);
  const url = supportedChain.coFheUrl;

  if (!url) {
    throw new CofheError({
      code: CofheErrorCode.MissingConfig,
      message: `CoFHE URL is not configured for chain <${chainId}>`,
      hint: 'Ensure this chain config includes a coFheUrl property.',
      context: { chainId },
    });
  }

  return url;
}

/**
 * Gets the ZK verifier URL for a chain, throws if not found
 * @param config - The cofhe configuration
 * @param chainId - The chain ID to look up
 * @returns The ZK verifier URL for the chain
 * @throws {CofheError} If the chain or URL is not found
 */
export function getZkVerifierUrlOrThrow(config: CofheConfig, chainId: number): string {
  const supportedChain = getSupportedChainOrThrow(config, chainId);
  const url = supportedChain.verifierUrl;

  if (!url) {
    throw new CofheError({
      code: CofheErrorCode.ZkVerifierUrlUninitialized,
      message: `ZK verifier URL is not configured for chain <${chainId}>`,
      hint: 'Ensure this chain config includes a verifierUrl property.',
      context: { chainId },
    });
  }

  return url;
}

/**
 * Gets the threshold network URL for a chain, throws if not found
 * @param config - The cofhe configuration
 * @param chainId - The chain ID to look up
 * @returns The threshold network URL for the chain
 * @throws {CofheError} If the chain or URL is not found
 */
export function getThresholdNetworkUrlOrThrow(config: CofheConfig, chainId: number): string {
  const supportedChain = getSupportedChainOrThrow(config, chainId);
  const url = supportedChain.thresholdNetworkUrl;

  if (!url) {
    throw new CofheError({
      code: CofheErrorCode.ThresholdNetworkUrlUninitialized,
      message: `Threshold network URL is not configured for chain <${chainId}>`,
      hint: 'Ensure this chain config includes a thresholdNetworkUrl property.',
      context: { chainId },
    });
  }

  return url;
}

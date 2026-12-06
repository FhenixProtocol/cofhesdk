import { z } from 'zod';

/**
 * Environment schema for @cofhe/sdk chains
 */
export const EnvironmentSchema = z.enum(['MOCK', 'TESTNET', 'MAINNET']);

/**
 * Zod schema for CofheChain validation
 */
export const CofheChainSchema = z.object({
  /** Chain ID */
  id: z.number().int().positive(),
  /** Human-readable chain name */
  name: z.string().min(1),
  /** Network identifier */
  network: z.string().min(1),
  /** coFhe service URL */
  coFheUrl: z.url(),
  /** Verifier service URL */
  verifierUrl: z.url(),
  /** Threshold network service URL */
  thresholdNetworkUrl: z.url(),
  /** Environment type */
  environment: EnvironmentSchema,
});

/**
 * What the SDK needs to know about a chain: its id, its names, the three CoFHE service URLs and the
 * environment. The built-in chains have this type. Write your own object of this type to point the
 * client at a CoFHE deployment that is not built in.
 */
export type CofheChain = z.infer<typeof CofheChainSchema>;

/**
 * The kind of deployment a chain is: `'MOCK'` (local mock contracts, no CoFHE services), `'TESTNET'` or
 * `'MAINNET'`. Read it from `chain.environment` to tell mocks from a real network.
 */
export type Environment = z.infer<typeof EnvironmentSchema>;

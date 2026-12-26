// Export types
export type { CofheChain, Environment } from './types.js';

// Import and export individual chains
import { sepolia } from './chains/sepolia.js';
import { arbSepolia } from './chains/arbSepolia.js';
import { baseSepolia } from './chains/baseSepolia.js';
import { ethereum } from './chains/ethereum.js';
import { arbitrum } from './chains/arbitrum.js';
import { hardhat } from './chains/hardhat.js';
import { localcofhe } from './chains/localcofhe.js';
import { stagingCofhe } from './chains/stagingCofhe.js';

export { sepolia, arbSepolia, baseSepolia, ethereum, arbitrum, hardhat, localcofhe, stagingCofhe };

/**
 * Every built-in chain, keyed by its export name. Use it to look a chain up by key, or pass
 * `Object.values(chains)` as `supportedChains` to allow all of them.
 */
export const chains = {
  sepolia,
  arbSepolia,
  baseSepolia,
  ethereum,
  arbitrum,
  hardhat,
  localcofhe,
  stagingCofhe,
} as const;

// Import CofheChain type for helper functions
import type { CofheChain } from './types.js';

/**
 * Finds the built-in chain for a chain id, or `undefined` when there is none. Use it to check whether
 * the chain a wallet is on is one CoFHE knows.
 *
 * `localcofhe` and `stagingCofhe` share the id 420105; this returns `localcofhe`.
 */
export const getChainById = (chainId: number): CofheChain | undefined => {
  return Object.values(chains).find((chain) => chain.id === chainId);
};

/**
 * Finds a built-in chain by its `name` or its `network` field, ignoring case: `'Arbitrum Sepolia'` and
 * `'arb-sepolia'` both give `arbSepolia`. Returns `undefined` when nothing matches.
 *
 * `hardhat` and `localcofhe` share the network `'localhost'`; this returns `hardhat`.
 */
export const getChainByName = (name: string): CofheChain | undefined => {
  return Object.values(chains).find(
    (chain) => chain.name.toLowerCase() === name.toLowerCase() || chain.network.toLowerCase() === name.toLowerCase()
  );
};

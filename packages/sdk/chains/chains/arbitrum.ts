import { defineChain } from '../defineChain.js';

/**
 * CoFHE on Arbitrum One (mainnet, chain id 42161): the chain and its CoFHE service URLs.
 * Add it to `supportedChains` in `createCofheConfig` to use the client on this chain.
 */
export const arbitrum = defineChain({
  id: 42161,
  name: 'Arbitrum One',
  network: 'arbitrum',
  coFheUrl: 'https://cofhe.mainnet.fhenix.zone',
  verifierUrl: 'https://cofhe-vrf.mainnet.fhenix.zone',
  thresholdNetworkUrl: 'https://cofhe-tn.mainnet.fhenix.zone',
  environment: 'MAINNET',
});

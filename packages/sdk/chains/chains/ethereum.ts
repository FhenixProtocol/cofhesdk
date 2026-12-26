import { defineChain } from '../defineChain.js';

/**
 * CoFHE on Ethereum mainnet (chain id 1): the chain and its CoFHE service URLs.
 * Add it to `supportedChains` in `createCofheConfig` to use the client on this chain.
 */
export const ethereum = defineChain({
  id: 1,
  name: 'Ethereum',
  network: 'ethereum',
  coFheUrl: 'https://cofhe.mainnet.fhenix.zone',
  verifierUrl: 'https://cofhe-vrf.mainnet.fhenix.zone',
  thresholdNetworkUrl: 'https://cofhe-tn.mainnet.fhenix.zone',
  environment: 'MAINNET',
});

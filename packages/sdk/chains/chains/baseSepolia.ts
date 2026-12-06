import { defineChain } from '../defineChain.js';

/**
 * CoFHE on Base Sepolia (testnet, chain id 84532): the chain and its CoFHE service URLs.
 * Add it to `supportedChains` in `createCofheConfig` to use the client on this chain.
 */
export const baseSepolia = defineChain({
  id: 84532,
  name: 'Base Sepolia',
  network: 'base-sepolia',
  coFheUrl: 'https://testnet-cofhe.fhenix.zone',
  verifierUrl: 'https://testnet-cofhe-vrf.fhenix.zone',
  thresholdNetworkUrl: 'https://testnet-cofhe-tn.fhenix.zone',
  environment: 'TESTNET',
});

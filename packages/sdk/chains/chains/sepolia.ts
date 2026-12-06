import { defineChain } from '../defineChain.js';

/**
 * CoFHE on Ethereum Sepolia (testnet, chain id 11155111): the chain and its CoFHE service URLs.
 * Add it to `supportedChains` in `createCofheConfig` to use the client on this chain.
 */
export const sepolia = defineChain({
  id: 11155111,
  name: 'Sepolia',
  network: 'sepolia',
  coFheUrl: 'https://testnet-cofhe.fhenix.zone',
  verifierUrl: 'https://testnet-cofhe-vrf.fhenix.zone',
  thresholdNetworkUrl: 'https://testnet-cofhe-tn.fhenix.zone',
  environment: 'TESTNET',
});

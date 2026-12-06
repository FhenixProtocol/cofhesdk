import { defineChain } from '../defineChain.js';

/**
 * CoFHE on Arbitrum Sepolia (testnet, chain id 421614): the chain and its CoFHE service URLs.
 * Add it to `supportedChains` in `createCofheConfig` to use the client on this chain.
 */
export const arbSepolia = defineChain({
  id: 421614,
  name: 'Arbitrum Sepolia',
  network: 'arb-sepolia',
  coFheUrl: 'https://testnet-cofhe.fhenix.zone',
  verifierUrl: 'https://testnet-cofhe-vrf.fhenix.zone',
  thresholdNetworkUrl: 'https://testnet-cofhe-tn.fhenix.zone',
  environment: 'TESTNET',
});

import { defineChain } from '../defineChain.js';

/**
 * A CoFHE stack running on your own machine (chain id 420105, services on 127.0.0.1). Add it to
 * `supportedChains` in `createCofheConfig` when you develop against a local CoFHE node.
 */
export const localcofhe = defineChain({
  id: 420105,
  name: 'Local Cofhe',
  network: 'localhost',
  coFheUrl: 'http://127.0.0.1:9448',
  verifierUrl: 'http://127.0.0.1:3001',
  thresholdNetworkUrl: 'http://127.0.0.1:3000',
  environment: 'TESTNET',
});

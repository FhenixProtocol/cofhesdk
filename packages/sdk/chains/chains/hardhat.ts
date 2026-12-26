import { defineChain } from '../defineChain.js';

/**
 * The local Hardhat network (chain id 31337), where CoFHE runs as mock contracts and no CoFHE service
 * is called. Add it to `supportedChains` in `createCofheConfig` for tests and local development.
 */
export const hardhat = defineChain({
  id: 31337,
  name: 'Hardhat',
  network: 'localhost',
  // These are unused in the mock environment
  coFheUrl: 'http://ignored-in-mock-environment',
  verifierUrl: 'http://ignored-in-mock-environment',
  thresholdNetworkUrl: 'http://ignored-in-mock-environment',
  environment: 'MOCK',
});

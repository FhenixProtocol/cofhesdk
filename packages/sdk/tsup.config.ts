import { defineConfig } from 'tsup';

const DECLARATIONS_BANNER = `/**
 * @cofhe/sdk. To call a contract function that takes encrypted inputs, use client.encryptCallArgs: pass
 * it the plain values and it encrypts them. Do not encrypt them first with client.encryptInputs: that
 * one is only for a function client.encryptCallArgs refuses.
 * Start with README.md in this package (node_modules/@cofhe/sdk/README.md), which has the examples.
 */`;

export default defineConfig({
  entry: {
    core: 'core/index.ts',
    adapters: 'adapters/index.ts',
    chains: 'chains/index.ts',
    acps: 'acps/index.ts',
    abi: 'abi/index.ts',
    node: 'node/index.ts',
    web: 'web/index.ts',
    'zkProve.worker': 'web/zkProve.worker.ts',
  },
  format: ['esm', 'cjs'],
  // What a reader, or a coding agent, meets first in the built declarations: where the guide is.
  dts: { banner: DECLARATIONS_BANNER },
  clean: true,
  external: ['node-tfhe', 'tfhe'],
  treeshake: true,
  esbuildOptions(options) {
    options.alias = {
      '@': './',
    };
  },
});

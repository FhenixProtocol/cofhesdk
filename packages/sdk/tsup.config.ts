import { defineConfig } from 'tsup';

const DECLARATIONS_BANNER = `/**
 * @cofhe/sdk. Start with README.md in this package (node_modules/@cofhe/sdk/README.md): it shows, with
 * examples, how to encrypt the inputs of a contract call, send them and decrypt the result.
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

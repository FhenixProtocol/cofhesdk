import { defineConfig } from 'tsup';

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
  dts: true,
  clean: true,
  external: ['node-tfhe', 'tfhe'],
  treeshake: true,
  esbuildOptions(options) {
    options.alias = {
      '@': './',
    };
  },
});

import { defineConfig } from 'tsup';

export default defineConfig([
  // The artifacts and the deploy function: no Node built-ins, usable from any environment.
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    treeshake: true,
    splitting: false,
    sourcemap: true,
    minify: false,
    external: [],
  },
  // The local node and the `cofhe-mocks` command: Node only.
  {
    entry: { node: 'src/node.ts', cli: 'src/cli.ts' },
    format: ['esm'],
    platform: 'node',
    dts: { entry: { node: 'src/node.ts' } },
    clean: false,
    splitting: false,
    sourcemap: true,
    minify: false,
  },
]);

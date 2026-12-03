import type { CofheClient } from '../core/clientTypes.js';

// This file is compiled by `pnpm -C packages/sdk check:types`.
// decryptForTx takes no ACP, so execute() is available on the builder from the start. The
// deprecated withACP(...) / withoutACP() still type-check so existing code keeps compiling.

declare const client: CofheClient;
declare const ctHash: bigint | string;

// NOTE: This file name matches Vitest defaults (`*.test.ts`), and some CI runs may accidentally
// execute it as a runtime test. Keep the type assertions, but ensure nothing runs at runtime.
// eslint-disable-next-line no-constant-condition
if (false) {
  // OK: no ACP mode to choose
  client.decryptForTx(ctHash).execute();

  // OK: after setChainId/setAccount
  client.decryptForTx(ctHash).setChainId(1).setAccount('0x0000000000000000000000000000000000000000').execute();

  // OK (deprecated, no effect)
  client.decryptForTx(ctHash).withACP().execute();
  client.decryptForTx(ctHash).withACP('0xdeadbeef').execute();
  client.decryptForTx(ctHash).withoutACP().execute();

  // @ts-expect-error Explicit undefined is still not an accepted argument
  client.decryptForTx(ctHash).withACP(undefined);
}

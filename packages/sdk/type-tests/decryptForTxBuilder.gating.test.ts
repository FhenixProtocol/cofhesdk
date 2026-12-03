import type { CofheClient } from '../core/clientTypes.js';

// This file is compiled by `pnpm -C packages/sdk check:types`.
// decryptForTx takes no ACP: execute() is available from the start, and there is no method that
// would accept an ACP.

declare const client: CofheClient;
declare const ctHash: bigint | string;

// NOTE: This file name matches Vitest defaults (`*.test.ts`), and some CI runs may accidentally
// execute it as a runtime test. Keep the type assertions, but ensure nothing runs at runtime.
// eslint-disable-next-line no-constant-condition
if (false) {
  // OK
  client.decryptForTx(ctHash).execute();
  client.decryptForTx(ctHash).setChainId(1).execute();

  // @ts-expect-error decryptForTx has no withACP()
  client.decryptForTx(ctHash).withACP();

  // @ts-expect-error decryptForTx has no setAccount(): the request does not depend on an account
  client.decryptForTx(ctHash).setAccount('0x0000000000000000000000000000000000000000');

  // @ts-expect-error decryptForTx has no withoutACP()
  client.decryptForTx(ctHash).withoutACP();
}

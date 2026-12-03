import type { DecryptForTxBuilderSelected, DecryptForTxBuilderUnset } from '../core/decrypt/decryptForTxBuilder.js';

// The two deprecated type names are now the same builder: execute() is always available, and the
// deprecated withACP() / withoutACP() can be called in any order because they do nothing.

declare const b: DecryptForTxBuilderUnset;
b.execute();

declare const bw: DecryptForTxBuilderSelected;
bw.execute();
bw.withoutACP().withACP().execute();

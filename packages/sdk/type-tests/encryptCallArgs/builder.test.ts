import type { ExternalUint32Hash } from '../../core/types.js';
import { abi, address, client, to, type Assert, type Equals, type Hex } from './setup.js';

// ─── The builder that comes back ───

const builder = client.encryptCallArgs({
  address,
  abi,
  functionName: 'fnEncryptedInput',
  args: (proof) => [5n, proof],
});

// It can be executed at once: the called contract is the consuming contract unless another is named.
type _ExecutesAtOnce = Assert<Equals<'execute' extends keyof typeof builder ? true : false, true>>;

// The setters keep the result type.
const configured = builder
  .setConsumingContract(to)
  .setAccount(to)
  .setChainId(1)
  .setSecurityZone(0)
  .setUseWorker(false)
  .onStep(() => {})
  .execute();
type _Configured = Assert<Equals<Awaited<typeof configured>, readonly [ExternalUint32Hash, Hex]>>;

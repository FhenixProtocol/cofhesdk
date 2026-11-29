import { createPublicClient, createWalletClient, custom } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCofheClient, createCofheConfig } from '../../node';
import { CofheErrorCode } from '../error';
import { DecryptForViewBuilder } from '../decrypt/decryptForViewBuilder';
import { FheTypes } from '../types';

describe('decryptForView type names', () => {
  const client = createCofheClient(createCofheConfig({ supportedChains: [] }));
  // Answers only what `connect` asks: the chain id (31337).
  const transport = custom({ request: async ({ method }) => (method === 'eth_chainId' ? '0x7a69' : null) });

  beforeAll(async () => {
    await client.connect(
      createPublicClient({ transport }),
      createWalletClient({ account: privateKeyToAccount(`0x${'11'.repeat(32)}`), transport })
    );
  });

  it.each([
    ['bool', FheTypes.Bool],
    ['uint64', FheTypes.Uint64],
    ['address', FheTypes.Uint160],
  ] as const)('%s is the FheTypes member', (name, utype) => {
    const builder = client.decryptForView(7n, name);

    expect(builder).toBeInstanceOf(DecryptForViewBuilder);
    expect(builder).toMatchObject({ utype });
  });

  it('passes an FheTypes member through', () => {
    expect(client.decryptForView(7n, FheTypes.Uint32)).toMatchObject({ utype: FheTypes.Uint32 });
  });

  it.each(['uint256', 'toString'])('throws INVALID_ARGUMENT naming the supported names for %s', (name) => {
    // @ts-expect-error not a type name
    expect(() => client.decryptForView(7n, name)).toThrow(
      expect.objectContaining({ code: CofheErrorCode.InvalidArgument, hint: expect.stringContaining('uint64') })
    );
  });
});

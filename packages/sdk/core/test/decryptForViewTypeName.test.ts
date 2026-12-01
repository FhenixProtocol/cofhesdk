import { describe, expect, it } from 'vitest';
import { createCofheClient, createCofheConfig } from '../../node';
import { CofheErrorCode } from '../error';
import { DecryptForViewBuilder } from '../decrypt/decryptForViewBuilder';
import { FheTypes } from '../types';

describe('decryptForView type names', () => {
  const client = createCofheClient(createCofheConfig({ supportedChains: [] }));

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

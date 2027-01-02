import { describe, it, expect } from 'vitest';
import { assertZkPackable, zkPack, type ZkCiphertextListBuilder } from '../encrypt/zkPackProveVerify.js';
import { cofheMocksCheckEncryptableBits } from '../encrypt/cofheMocksZkVerifySign.js';
import { CofheErrorCode, isCofheError, type CofheError } from '../error.js';
import { Encryptable, FheTypes, type EncryptableItem } from '../types.js';

// A ZK_PACK_FAILED error is logged with `toString()` or `serialize()`, which print `context`.
// The values being encrypted must not appear there.

const secret = 123456789012345678901234567890n;

// 17 x uint128 = 2176 bits, over the 2048-bit limit of one proof
const tooManyBits = (): EncryptableItem[] => Array.from({ length: 17 }, () => Encryptable.uint128(secret));

const noop = () => undefined;
const noopZkBuilder: ZkCiphertextListBuilder = {
  push_boolean: noop,
  push_u8: noop,
  push_u16: noop,
  push_u32: noop,
  push_u64: noop,
  push_u128: noop,
  push_u160: noop,
  build_with_proof_packed: () => {
    throw new Error('not built in this test');
  },
};

const caught = async (fn: () => unknown): Promise<CofheError> => {
  try {
    await fn();
  } catch (error) {
    if (isCofheError(error, CofheErrorCode.ZkPackFailed)) return error;
    throw error;
  }
  throw new Error('expected a ZK_PACK_FAILED error');
};

const expectNoPlaintext = (error: CofheError) => {
  for (const text of [error.message, error.toString(), error.serialize()]) {
    expect(text).not.toContain(secret.toString());
  }
};

describe('ZK_PACK_FAILED errors do not carry the plaintexts', () => {
  it('over the bit limit, on the production path', async () => {
    const error = await caught(() => assertZkPackable(tooManyBits()));

    expectNoPlaintext(error);
    expect(error.context).toEqual({ totalBits: 2176, maxBits: 2048, utypes: Array(17).fill(FheTypes.Uint128) });
  });

  it('over the bit limit, on the mocks path', async () => {
    const error = await caught(() => cofheMocksCheckEncryptableBits(tooManyBits()));

    expectNoPlaintext(error);
    expect(error.context).toEqual({ totalBits: 2176, maxBits: 2048, utypes: Array(17).fill(FheTypes.Uint128) });
  });

  it('for an input that was not made with Encryptable', async () => {
    const handMade = { utype: 99, data: secret, securityZone: 0 } as unknown as EncryptableItem;
    const error = await caught(() => zkPack([handMade], noopZkBuilder));

    expectNoPlaintext(error);
    expect(error.context).toEqual({ utype: 99 });
  });
});

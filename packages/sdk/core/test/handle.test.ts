import { describe, expect, it } from 'vitest';
import { CofheErrorCode } from '../error';
import { assertHandleIsSet, assertUtypeMatchesHandle, parseHandle, valueKindOf } from '../handle';
import { FheTypes } from '../types';

/** A handle with the given type byte and security zone in its low two bytes, as the Task Manager writes them. */
const handleOf = (typeByte: number, securityZone = 0) =>
  (0xabcdefn << 16n) | (BigInt(typeByte) << 8n) | BigInt(securityZone & 0xff);

describe('parseHandle', () => {
  it('gives every form the SDK sends a handle in', () => {
    const handle = parseHandle(handleOf(FheTypes.Uint64));

    expect(handle.value).toBe(handleOf(FheTypes.Uint64));
    expect(handle.wire).toHaveLength(64);
    expect(handle.wire).toBe('abcdef0500'.padStart(64, '0'));
    expect(handle.hex).toBe(`0x${handle.wire}`);
  });

  it.each([
    ['a bigint', 1280n],
    ['a decimal string', '1280'],
    ['a 0x string', '0x500'],
    ['a padded bytes32 string', `0x${'500'.padStart(64, '0')}`],
  ])('reads the same handle from %s', (_form, input) => {
    expect(parseHandle(input)).toMatchObject({ value: 1280n, utype: FheTypes.Uint64 });
  });

  it('reads the type, the trivial bit and the security zone', () => {
    expect(parseHandle(handleOf(FheTypes.Bool))).toMatchObject({ utype: FheTypes.Bool, isTrivial: false });
    expect(parseHandle(handleOf(FheTypes.Uint160, 3))).toMatchObject({ utype: FheTypes.Uint160, securityZone: 3 });
    // The top bit of the type byte marks a trivial encryption and is not part of the type.
    expect(parseHandle(handleOf(0x80 | FheTypes.Uint32))).toMatchObject({ utype: FheTypes.Uint32, isTrivial: true });
    // The security zone is an int8.
    expect(parseHandle(handleOf(FheTypes.Uint8, -1)).securityZone).toBe(-1);
  });

  it.each([
    ['text', 'not-a-handle'],
    ['a decimal fraction', '1.5'],
    ['a negative number', -1n],
    ['more than 32 bytes', 1n << 256n],
  ])('rejects %s with INVALID_ARGUMENT', (_what, input) => {
    expect(() => parseHandle(input)).toThrowError(expect.objectContaining({ code: CofheErrorCode.InvalidArgument }));
  });

  it('keeps the handle out of the error: it may be all a caller logs', () => {
    try {
      parseHandle('secret-looking-value');
      expect.unreachable();
    } catch (error) {
      expect(String((error as Error).message)).not.toContain('secret-looking-value');
    }
  });
});

describe('assertHandleIsSet', () => {
  it.each([
    ['a bigint', 0n],
    ['a decimal string', '0'],
    ['a bytes32 string', `0x${'0'.repeat(64)}`],
  ])('rejects a zero handle given as %s with INVALID_ARGUMENT', (_form, input) => {
    expect(() => assertHandleIsSet(parseHandle(input))).toThrowError(
      expect.objectContaining({ code: CofheErrorCode.InvalidArgument, message: expect.stringContaining('zero') })
    );
  });

  it('accepts any other handle, also one whose type byte is 0', () => {
    expect(() => assertHandleIsSet(parseHandle(handleOf(FheTypes.Bool)))).not.toThrow();
    expect(() => assertHandleIsSet(parseHandle(1n))).not.toThrow();
  });
});

describe('assertUtypeMatchesHandle', () => {
  it('accepts the type the handle holds', () => {
    expect(() => assertUtypeMatchesHandle(parseHandle(handleOf(FheTypes.Bool)), FheTypes.Bool)).not.toThrow();
    expect(() => assertUtypeMatchesHandle(parseHandle(handleOf(FheTypes.Uint160)), FheTypes.Uint160)).not.toThrow();
  });

  it('accepts another uint width: the plaintext is the same bigint', () => {
    expect(() => assertUtypeMatchesHandle(parseHandle(handleOf(FheTypes.Uint8)), FheTypes.Uint64)).not.toThrow();
  });

  it.each([
    ['a uint64 as a bool', FheTypes.Uint64, FheTypes.Bool],
    ['a bool as a uint32', FheTypes.Bool, FheTypes.Uint32],
    ['an address as a uint128', FheTypes.Uint160, FheTypes.Uint128],
    ['a uint8 as an address', FheTypes.Uint8, FheTypes.Uint160],
  ])('rejects reading %s', (_what, held, requested) => {
    expect(() => assertUtypeMatchesHandle(parseHandle(handleOf(held)), requested)).toThrowError(
      expect.objectContaining({
        code: CofheErrorCode.InvalidUtype,
        context: { handleUtype: held, requestedUtype: requested },
      })
    );
  });

  it('rejects a handle whose type the SDK does not decrypt', () => {
    expect(valueKindOf(0x78)).toBeUndefined();
    expect(() => assertUtypeMatchesHandle(parseHandle(handleOf(0x78)), FheTypes.Uint32)).toThrowError(
      expect.objectContaining({ code: CofheErrorCode.InvalidUtype })
    );
  });
});

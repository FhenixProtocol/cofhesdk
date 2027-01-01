import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tnSealOutputV2 } from '../decrypt/tnSealOutputV2';
import { assertOutputsMatchInputs, zkVerifyBatch } from '../encrypt/zkPackProveVerify';
import { CofheErrorCode } from '../error';
import { fetchKeysFromUrl } from '../fetchKeys';
import { Encryptable, FheTypes } from '../types';

// What a CoFHE service answers is input like any other. These cover the answers that used to be
// taken on trust: cast to the expected type and read into.

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('verifier answer', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const verify = () =>
    zkVerifyBatch(
      'http://verifier.local',
      new Uint8Array([1]),
      '0x00000000000000000000000000000000000000aa',
      0,
      11155111,
      '0x00000000000000000000000000000000000000bb'
    );

  const signature = '0x' + 'ab'.repeat(64);
  const ciphertexts = [{ ct_hash: '1', ct_type: FheTypes.Uint8 }];

  it('accepts a well-formed answer', async () => {
    fetchMock.mockResolvedValue(json({ status: 'success', data: { ciphertexts, signature, recid: 1 } }));

    await expect(verify()).resolves.toEqual({ outputs: ciphertexts, signature: `${signature}1c` });
  });

  it.each([
    ['decimal', '12'],
    ['0x-prefixed', `0x${'ab'.repeat(32)}`],
    ['the largest', `0x${'f'.repeat(64)}`],
  ])('accepts a %s ct_hash', async (_what, ct_hash) => {
    const outputs = [{ ct_hash, ct_type: FheTypes.Uint8 }];
    fetchMock.mockResolvedValue(json({ status: 'success', data: { ciphertexts: outputs, signature, recid: 0 } }));

    await expect(verify()).resolves.toMatchObject({ outputs });
  });

  it.each<[string, unknown]>([
    ['no data', { status: 'success' }],
    ['null', null],
    ['no signature', { status: 'success', data: { ciphertexts, recid: 0 } }],
    ['an empty signature', { status: 'success', data: { ciphertexts, signature: '', recid: 0 } }],
    ['no recid', { status: 'success', data: { ciphertexts, signature } }],
    ['a recid that is not 0 or 1', { status: 'success', data: { ciphertexts, signature, recid: 27 } }],
    ['no ciphertexts', { status: 'success', data: { signature, recid: 0 } }],
    ['ciphertexts that are not a list', { status: 'success', data: { ciphertexts: {}, signature, recid: 0 } }],
    [
      'a ciphertext without a hash',
      { status: 'success', data: { ciphertexts: [{ ct_type: 2 }], signature, recid: 0 } },
    ],
    [
      'a ciphertext without a type',
      { status: 'success', data: { ciphertexts: [{ ct_hash: '1' }], signature, recid: 0 } },
    ],
    ['a null ciphertext', { status: 'success', data: { ciphertexts: [null], signature, recid: 0 } }],
    // `BigInt('')` and `BigInt(' ')` are `0n`: these used to come back as the zero handle.
    ...[
      ['an empty', ''],
      ['a blank', ' '],
      ['a zero', '0'],
      ['a zero hex', `0x${'00'.repeat(32)}`],
      // These used to fail as INVALID_ARGUMENT, which blames the caller.
      ['a non-numeric', 'abc'],
      ['a bare 0x', '0x'],
      ['a negative', '-1'],
      ['a binary-notation', '0b1'],
      ['a too long', `0x${'f'.repeat(65)}`],
      // A JSON number cannot hold 256 bits.
      ['a JSON number', 12],
      ['a null', null],
    ].map(([what, ct_hash]): [string, unknown] => [
      `${what} ct_hash`,
      { status: 'success', data: { ciphertexts: [{ ct_hash, ct_type: 2 }], signature, recid: 0 } },
    ]),
  ])('rejects an answer with %s as ZK_VERIFY_FAILED', async (_what, body) => {
    fetchMock.mockResolvedValue(json(body));

    const error = await verify().catch((e: unknown) => e);

    expect(error).toMatchObject({ code: CofheErrorCode.ZkVerifyFailed });
    // Named as a malformed answer, not as the TypeError it used to end in.
    expect((error as { cause?: Error }).cause?.message).toContain('response malformed');
  });
});

describe('assertOutputsMatchInputs', () => {
  const items = [Encryptable.uint64(1n), Encryptable.bool(true)];
  const outputs = [
    { ct_hash: '1', ct_type: FheTypes.Uint64 },
    { ct_hash: '2', ct_type: FheTypes.Bool },
  ];

  it('accepts one output per input, each of its type', () => {
    expect(() => assertOutputsMatchInputs(outputs, items)).not.toThrow();
  });

  it.each([
    ['fewer outputs than inputs', outputs.slice(0, 1)],
    ['more outputs than inputs', [...outputs, outputs[0]]],
    ['no outputs', []],
  ])('rejects %s', (_what, answered) => {
    expect(() => assertOutputsMatchInputs(answered, items)).toThrowError(
      expect.objectContaining({
        code: CofheErrorCode.ZkVerifyFailed,
        context: { outputs: answered.length, inputs: 2 },
      })
    );
  });

  it('rejects outputs in another order: the result is typed by position', () => {
    expect(() => assertOutputsMatchInputs([outputs[1], outputs[0]], items)).toThrowError(
      expect.objectContaining({
        code: CofheErrorCode.ZkVerifyFailed,
        context: { index: 0, returnedType: FheTypes.Bool, expectedType: FheTypes.Uint64 },
      })
    );
  });
});

describe('sealoutput answer', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const sealOutput = () =>
    tnSealOutputV2({
      ctHash: 5n << 8n,
      chainId: 1,
      acp: { issuer: '0x00000000000000000000000000000000000000aa' } as never,
      thresholdNetworkUrl: 'http://tn.local',
    });

  const sealed = { data: [1, 2], public_key: [3, 4], nonce: [5, 6] };

  it('accepts both layouts of a sealed result', async () => {
    const expected = {
      data: new Uint8Array([1, 2]),
      public_key: new Uint8Array([3, 4]),
      nonce: new Uint8Array([5, 6]),
    };

    fetchMock.mockResolvedValue(json({ request_id: 'r', sealed }));
    await expect(sealOutput()).resolves.toEqual(expected);

    fetchMock.mockResolvedValue(
      json({ request_id: null, sealed_data: [1, 2], ephemeral_public_key: [3, 4], nonce: [5, 6] })
    );
    await expect(sealOutput()).resolves.toEqual(expected);
  });

  it.each([
    ['a body that is not an object', 'sealed', CofheErrorCode.SealOutputFailed],
    ['an array', [sealed], CofheErrorCode.SealOutputFailed],
    ['no sealed data', { request_id: 'r' }, CofheErrorCode.SealOutputReturnedNull],
    ['sealed data that is not an object', { sealed: 'AQID' }, CofheErrorCode.SealOutputReturnedNull],
    ['a sealed field that is missing', { sealed: { data: [1], nonce: [2] } }, CofheErrorCode.SealOutputReturnedNull],
    [
      'a sealed field that is not bytes',
      { sealed: { ...sealed, nonce: [1, 256] } },
      CofheErrorCode.SealOutputReturnedNull,
    ],
    ['a sealed field that is a string', { sealed: { ...sealed, data: 'AQID' } }, CofheErrorCode.SealOutputReturnedNull],
  ])('rejects %s', async (_what, body, code) => {
    fetchMock.mockResolvedValue(json(body));

    await expect(sealOutput()).rejects.toMatchObject({ code });
  });
});

describe('key download', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const accept = () => {};
  const publicKey = '0x' + '45'.repeat(8000);
  const keys = (url: string) => (url.endsWith('/GetCrs') ? { crs: '0x' + '67'.repeat(64) } : { publicKey });

  beforeEach(() => {
    fetchMock = vi.fn(async (url: string) => json(keys(url)));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports an error status as one, not as a key that is missing', async () => {
    fetchMock.mockImplementation(async () => json({ error: 'unavailable' }, 503));

    await expect(fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept)).rejects.toThrow(
      'CoFHE answered HTTP 503'
    );
  });

  it.each([
    ['null', null],
    ['a list', []],
    ['a string', 'key'],
  ])('reports a body that is %s as a key that is missing, not as a failed request', async (_what, body) => {
    fetchMock.mockImplementation(async () => json(body));

    await expect(fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept)).rejects.toThrow(
      'fetched result invalid: missing or not a string'
    );
  });

  it('shares one download between encrypts that start together', async () => {
    const [first, second] = await Promise.all([
      fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept),
      fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept),
    ]);

    expect(first).toEqual(second);
    // One request for the key and one for the CRS, not two of each.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('downloads again once the shared download has settled: it is not a cache', async () => {
    await fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept);
    await fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept);

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('does not share a download across security zones', async () => {
    await Promise.all([
      fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept),
      fetchKeysFromUrl('http://cofhe.local', 1, 1, accept, accept),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('retries after a shared download failed', async () => {
    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept)).rejects.toThrow();

    await expect(fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept)).resolves.toBeDefined();
  });
});

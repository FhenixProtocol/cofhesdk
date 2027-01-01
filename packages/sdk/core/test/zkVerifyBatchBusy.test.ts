import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { zkVerifyBatch } from '../encrypt/zkPackProveVerify';
import { CofheError, CofheErrorCode } from '../error';

const failure = (status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ status: 'error', data: { message: 'temporary failure, try again' } }), {
    status,
    headers,
  });

const ok = () =>
  new Response(
    JSON.stringify({
      status: 'success',
      data: { ciphertexts: [{ ct_hash: '1', ct_type: 2 }], signature: '0x' + 'ab'.repeat(64), recid: 0 },
    }),
    { status: 200 }
  );

/** An answer whose headers arrive and whose body breaks off, as when the connection is cut. */
const cutOff = (status: number) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new TypeError('terminated'));
      },
    }),
    { status }
  );

const verify = () =>
  zkVerifyBatch(
    'http://verifier.local',
    new Uint8Array([1]),
    '0x00000000000000000000000000000000000000aa',
    0,
    11155111,
    '0x00000000000000000000000000000000000000bb'
  );

describe('zkVerifyBatch retry on a temporary verifier failure', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    // Half of each jitter window: the waits are 500 ms, 1 s and 2 s.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the same proof again after a 503 and returns the verified result', async () => {
    fetchMock.mockResolvedValueOnce(failure(503)).mockResolvedValueOnce(ok());

    const pending = verify();
    await vi.advanceTimersByTimeAsync(499);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    const result = await pending;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.outputs).toEqual([{ ct_hash: '1', ct_type: 2 }]);
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
  });

  it('retries a load-balancer 502, a 504 and a network error, with growing waits', async () => {
    fetchMock
      .mockResolvedValueOnce(failure(502))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(failure(504))
      .mockResolvedValueOnce(ok());

    const pending = verify();
    await vi.advanceTimersByTimeAsync(500);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(2000);

    await expect(pending).resolves.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('ignores Retry-After', async () => {
    fetchMock.mockResolvedValueOnce(failure(503, { 'Retry-After': '120' })).mockResolvedValueOnce(ok());

    const pending = verify();
    await vi.advanceTimersByTimeAsync(500);

    await expect(pending).resolves.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fails with ZK_VERIFY_FAILED after three retries', async () => {
    fetchMock.mockImplementation(async () => failure(503));

    const pending = verify();
    const assertion = expect(pending).rejects.toMatchObject({ code: CofheErrorCode.ZkVerifyFailed, httpStatus: 503 });
    await vi.advanceTimersByTimeAsync(3500);

    await assertion;
    await expect(pending).rejects.toBeInstanceOf(CofheError);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('starts no attempt after 30 s, counting the wait before it', async () => {
    // The answer comes at 29.6 s; with the 500 ms wait, a retry would start at 30.1 s.
    fetchMock.mockImplementation(
      () => new Promise<Response>((resolve) => setTimeout(() => resolve(failure(503)), 29_600))
    );

    const pending = verify();
    const assertion = expect(pending).rejects.toMatchObject({ code: CofheErrorCode.ZkVerifyFailed, httpStatus: 503 });
    await vi.advanceTimersByTimeAsync(29_600);

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails with the network error as cause when no answer ever arrives', async () => {
    const networkError = new TypeError('fetch failed');
    fetchMock.mockRejectedValue(networkError);

    const pending = verify();
    const assertion = expect(pending).rejects.toMatchObject({
      code: CofheErrorCode.ZkVerifyFailed,
      httpStatus: undefined,
      cause: networkError,
    });
    await vi.advanceTimersByTimeAsync(3500);

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it.each([500, 400])('does not retry a %i', async (status) => {
    fetchMock.mockResolvedValueOnce(failure(status));

    await expect(verify()).rejects.toMatchObject({ code: CofheErrorCode.ZkVerifyFailed, httpStatus: status });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // A 400 or a 500 is final only when it arrives whole: the body says why the verifier refused.
  it.each([400, 500, 200])('retries a %i whose body breaks off, and stops at the whole answer', async (status) => {
    fetchMock.mockImplementationOnce(async () => cutOff(status)).mockImplementationOnce(async () => failure(400));

    const pending = verify();
    const assertion = expect(pending).rejects.toMatchObject({
      code: CofheErrorCode.ZkVerifyFailed,
      httpStatus: 400,
      cause: { message: expect.stringContaining('temporary failure, try again') },
    });
    await vi.advanceTimersByTimeAsync(3500);

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps the status when the body breaks off on every attempt', async () => {
    fetchMock.mockImplementation(async () => cutOff(400));

    const pending = verify();
    const assertion = expect(pending).rejects.toMatchObject({
      code: CofheErrorCode.ZkVerifyFailed,
      httpStatus: 400,
      cause: { message: 'terminated' },
    });
    await vi.advanceTimersByTimeAsync(3500);

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('reports no status when the last attempt got no answer at all', async () => {
    fetchMock.mockImplementationOnce(async () => cutOff(400)).mockRejectedValue(new TypeError('fetch failed'));

    const pending = verify();
    const assertion = expect(pending).rejects.toMatchObject({
      code: CofheErrorCode.ZkVerifyFailed,
      httpStatus: undefined,
    });
    await vi.advanceTimersByTimeAsync(3500);

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['an HTML page', '<!doctype html><html><body>Sign in</body></html>'],
    ['an empty body', ''],
  ])('does not retry a 200 with %s: an answer arrived, and it is not JSON', async (_what, page) => {
    fetchMock.mockImplementation(async () => new Response(page, { status: 200 }));

    const pending = verify();
    const assertion = expect(pending).rejects.toMatchObject({
      code: CofheErrorCode.ZkVerifyFailed,
      cause: { message: expect.stringContaining('response malformed - not JSON') },
    });
    await vi.advanceTimersByTimeAsync(3500);

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

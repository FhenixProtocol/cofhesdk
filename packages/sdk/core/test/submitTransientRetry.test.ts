import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { tnDecryptV2 } from '../decrypt/tnDecryptV2.js';
import { tnSealOutputV2 } from '../decrypt/tnSealOutputV2.js';
import { CofheErrorCode } from '../error.js';

// The network itself did not answer: no answer at all, or a 5xx other than 500 without an error code
// of the API (what a load balancer sends while the service restarts). The submit loop sends the same
// request again, a few times. An answer with an error code is final.

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('submit retry when the network itself did not answer', () => {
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

  describe.each([
    { name: 'decrypt', run: tnDecryptV2, failed: CofheErrorCode.DecryptFailed },
    { name: 'sealoutput', run: tnSealOutputV2, failed: CofheErrorCode.SealOutputFailed },
  ])('$name', ({ run, failed }) => {
    const call = () => run({ ctHash: 1n, chainId: 1, acp: {} as any, thresholdNetworkUrl: 'http://tn.local' } as any);

    it('sends the request again after a 503 and after a network error', async () => {
      fetchMock
        .mockResolvedValueOnce(json(503, {}))
        .mockRejectedValueOnce(new TypeError('fetch failed'))
        // Anything that ends the call: a coded error is enough to see that the third attempt ran.
        .mockResolvedValueOnce(json(401, { error: 'acp_denied' }));

      const pending = call();
      const assertion = expect(pending).rejects.toMatchObject({ code: CofheErrorCode.ACPDenied });
      await vi.advanceTimersByTimeAsync(1500);

      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
    });

    it.each([
      { status: 500, error: 'internal_error', code: CofheErrorCode.InternalError },
      { status: 502, error: 'ct_source_error', code: CofheErrorCode.CtSourceError },
      { status: 504, error: 'ct_source_timeout', code: CofheErrorCode.CtSourceTimeout },
    ])('does not retry a $status with the code $error: the network itself answered', async (c) => {
      fetchMock.mockResolvedValueOnce(json(c.status, { error: c.error }));

      await expect(call()).rejects.toMatchObject({ code: c.code, apiErrorCode: c.error, httpStatus: c.status });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not retry a 500 without an error code', async () => {
      fetchMock.mockResolvedValueOnce(new Response('Internal Server Error', { status: 500 }));

      await expect(call()).rejects.toMatchObject({ code: failed, httpStatus: 500 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it.each([502, 504])('sends the request again after a %i without an error code', async (status) => {
      fetchMock
        .mockResolvedValueOnce(new Response('Bad Gateway', { status }))
        .mockResolvedValueOnce(json(401, { error: 'acp_denied' }));

      const pending = call();
      const assertion = expect(pending).rejects.toMatchObject({ code: CofheErrorCode.ACPDenied });
      await vi.advanceTimersByTimeAsync(500);

      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fails with the 503 when it outlasts the retries', async () => {
      fetchMock.mockImplementation(async () => json(503, {}));

      const pending = call();
      const assertion = expect(pending).rejects.toMatchObject({ code: failed, httpStatus: 503 });
      await vi.advanceTimersByTimeAsync(3500);

      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it('reports each wait to onPoll, like the other waits of the loop', async () => {
      fetchMock.mockResolvedValueOnce(json(503, {})).mockResolvedValueOnce(json(401, { error: 'acp_denied' }));
      const onPoll = vi.fn();

      const pending = run({ ctHash: 1n, chainId: 1, acp: {}, thresholdNetworkUrl: 'http://tn.local', onPoll } as any);
      const assertion = expect(pending).rejects.toMatchObject({ code: CofheErrorCode.ACPDenied });
      await vi.advanceTimersByTimeAsync(500);

      await assertion;
      expect(onPoll).toHaveBeenCalledTimes(1);
      expect(onPoll).toHaveBeenCalledWith(expect.objectContaining({ attemptIndex: 0, intervalMs: 500 }));
    });

    it('fails as before when the network error outlasts the retries', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      const pending = call();
      const assertion = expect(pending).rejects.toMatchObject({ code: failed });
      await vi.advanceTimersByTimeAsync(3500);

      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });
  });
});

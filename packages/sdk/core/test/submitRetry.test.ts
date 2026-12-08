import { describe, it, expect, vi } from 'vitest';
import { readSubmitError, submitRetryDelayMs, throwIfSubmitRetryTimedOut } from '../decrypt/submitRetry.js';
import { CofheError, CofheErrorCode } from '../error.js';

const makeResponse = (opts: {
  ok: boolean;
  status: number;
  statusText?: string;
  json: () => Promise<unknown>;
}): Response => {
  return {
    ok: opts.ok,
    status: opts.status,
    statusText: opts.statusText ?? '',
    json: opts.json,
  } as unknown as Response;
};

describe('readSubmitError', () => {
  const read = (status: number, body: unknown, fallback = CofheErrorCode.DecryptFailed) =>
    readSubmitError(makeResponse({ ok: false, status, json: async () => body }), fallback);

  it('maps the error code of the API to its CofheErrorCode', async () => {
    expect(await read(500, { error: 'internal_error', error_message: 'decrypt task panicked' })).toEqual({
      status: 500,
      retryReason: undefined,
      cofheErrorCode: CofheErrorCode.InternalError,
      apiErrorCode: 'internal_error',
      errorMessage: 'decrypt task panicked',
    });
  });

  it('uses the fallback code when the body has no error code', async () => {
    expect(await read(400, {}, CofheErrorCode.SealOutputFailed)).toMatchObject({
      status: 400,
      cofheErrorCode: CofheErrorCode.SealOutputFailed,
      apiErrorCode: undefined,
    });
  });

  it('gives ct_not_found a hint and no retry reason', async () => {
    expect(await read(404, { error: 'ct_not_found' })).toMatchObject({
      cofheErrorCode: CofheErrorCode.CtNotFound,
      apiErrorCode: 'ct_not_found',
      retryReason: undefined,
      hint: expect.stringContaining('no ciphertext for this handle'),
    });
  });

  it('names the reason an error may be sent again', async () => {
    const reason = async (status: number, error?: string) => (await read(status, { error })).retryReason;

    expect(await reason(502)).toBe('server-temporary-error');
    expect(await reason(503)).toBe('server-temporary-error');
    expect(await reason(504)).toBe('server-temporary-error');
    expect(await reason(500)).toBeUndefined();
    expect(await reason(401, 'acp_denied')).toBe('access-denied');
    expect(await reason(403, 'not_publicly_allowed')).toBe('access-denied');
    // With an error code the network itself answered: final, whatever the status.
    expect(await reason(502, 'ct_source_error')).toBeUndefined();
    expect(await reason(502, 'commitment_mismatch')).toBeUndefined();
    expect(await reason(504, 'ct_source_timeout')).toBeUndefined();
    expect(await reason(500, 'internal_error')).toBeUndefined();
  });
});

describe('submitRetryDelayMs', () => {
  it('waits 0.5–1 s first, then 1–2 s, and never past the time left', () => {
    const random = vi.spyOn(Math, 'random');

    random.mockReturnValue(0);
    expect(submitRetryDelayMs(true, Infinity)).toBe(500);
    expect(submitRetryDelayMs(false, Infinity)).toBe(1000);

    random.mockReturnValue(0.999999);
    expect(submitRetryDelayMs(true, Infinity)).toBeCloseTo(1000, 0);
    expect(submitRetryDelayMs(false, Infinity)).toBeCloseTo(2000, 0);
    expect(submitRetryDelayMs(false, 300)).toBe(300);

    random.mockRestore();
  });
});

describe('throwIfSubmitRetryTimedOut', () => {
  const baseParams = {
    operationLabel: 'decrypt',
    errorCode: CofheErrorCode.DecryptFailed,
    thresholdNetworkUrl: 'http://threshold.local',
    body: { some: 'body' },
    attemptIndex: 3,
  };

  it('does not throw when under both budgets', () => {
    expect(() =>
      throwIfSubmitRetryTimedOut({
        ...baseParams,
        status: 204,
        elapsedMs: 1000,
        overallTimeoutMs: 300_000,
      })
    ).not.toThrow();
  });

  it('throws the generic operation error once the overall timeout elapses (204)', () => {
    try {
      throwIfSubmitRetryTimedOut({
        ...baseParams,
        status: 204,
        elapsedMs: 300_001,
        overallTimeoutMs: 300_000,
      });
      expect.fail('expected throwIfSubmitRetryTimedOut to throw');
    } catch (error) {
      const cofheError = error as CofheError;
      expect(cofheError.code).toBe(CofheErrorCode.DecryptFailed);
      expect(cofheError.apiErrorCode).toBeUndefined();
      expect(cofheError.shortMessage).toBe('decrypt result was not ready after retrying for 300000ms');
    }
  });
});

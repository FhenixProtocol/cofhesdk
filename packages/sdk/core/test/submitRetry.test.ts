import { describe, it, expect, vi } from 'vitest';
import { classifySubmitResponse, submitRetryDelayMs, throwIfSubmitRetryTimedOut } from '../decrypt/submitRetry.js';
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

describe('classifySubmitResponse', () => {
  it('classifies 204 as retryable without reading the body', async () => {
    const json = vi.fn(async () => {
      throw new Error('json() should not be called for 204');
    });
    const response = makeResponse({ ok: true, status: 204, json });

    const result = await classifySubmitResponse({ response, fallbackErrorCode: CofheErrorCode.DecryptFailed });

    expect(result).toEqual({ kind: 'not-ready', status: 204 });
    expect(json).not.toHaveBeenCalled();
  });

  it('classifies 200 as parse-json', async () => {
    const response = makeResponse({ ok: true, status: 200, json: async () => ({}) });

    const result = await classifySubmitResponse({ response, fallbackErrorCode: CofheErrorCode.DecryptFailed });

    expect(result).toEqual({ kind: 'parse-json' });
  });

  it('classifies 404 ct_not_found as fatal CtNotFound, not retryable', async () => {
    const response = makeResponse({
      ok: false,
      status: 404,
      json: async () => ({ error: 'ct_not_found' }),
    });

    const result = await classifySubmitResponse({ response, fallbackErrorCode: CofheErrorCode.DecryptFailed });

    expect(result).toMatchObject({
      kind: 'http-error',
      status: 404,
      cofheErrorCode: CofheErrorCode.CtNotFound,
      apiErrorCode: 'ct_not_found',
    });
  });

  it('classifies other non-ok statuses as fatal with the mapped error code', async () => {
    const response = makeResponse({
      ok: false,
      status: 500,
      json: async () => ({ error: 'internal_error', error_message: 'decrypt task panicked' }),
    });

    const result = await classifySubmitResponse({ response, fallbackErrorCode: CofheErrorCode.SealOutputFailed });

    expect(result).toEqual({
      kind: 'http-error',
      status: 500,
      retryReason: undefined,
      cofheErrorCode: CofheErrorCode.InternalError,
      apiErrorCode: 'internal_error',
      errorMessage: 'decrypt task panicked',
    });
  });

  it('names the reason an error may be sent again', async () => {
    const classify = (status: number, error?: string) =>
      classifySubmitResponse({
        response: makeResponse({ ok: false, status, json: async () => ({ error }) }),
        fallbackErrorCode: CofheErrorCode.DecryptFailed,
      });

    expect(await classify(502)).toMatchObject({ kind: 'http-error', retryReason: 'server-error' });
    expect(await classify(503)).toMatchObject({ retryReason: 'server-error' });
    expect(await classify(504)).toMatchObject({ retryReason: 'server-error' });
    expect(((await classify(500)) as any).retryReason).toBeUndefined();
    expect(await classify(401, 'acp_denied')).toMatchObject({ retryReason: 'access-denied' });
    expect(await classify(403, 'not_publicly_allowed')).toMatchObject({ retryReason: 'access-denied' });
    // An error code in the body does not change it.
    expect(await classify(502, 'ct_source_error')).toMatchObject({ retryReason: 'server-error' });
    expect(await classify(504, 'ct_source_timeout')).toMatchObject({ retryReason: 'server-error' });
    expect(((await classify(500, 'internal_error')) as any).retryReason).toBeUndefined();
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

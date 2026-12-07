import { CofheError, CofheErrorCode } from '../error.js';
import { mapApiErrorCodeToCofheErrorCode, parseApiErrorResponseBody } from './apiError.js';

/**
 * Wait before sending a submit again after a 204: random in the upper half of a 1 s window the first
 * time and of a 2 s window after that, so 0.5–1 s, then 1–2 s. Clients that got a 204 together, for
 * example while the network sheds load, do not all come back at the same moment. The windows stay
 * short because a ciphertext usually becomes ready within seconds. The wait never runs past
 * `remainingMs`, the time left in the caller's budget.
 */
export function submitRetryDelayMs(firstWait: boolean, remainingMs: number): number {
  return Math.min((firstWait ? 500 : 1000) * (1 + Math.random()), remainingMs);
}

/** No retry of an access-denied answer unless the caller asks for one. */
export const DEFAULT_ACCESS_DENIED_RETRY_TIMEOUT_MS = 0;

/** Wait between two access-denied retries. */
export const ACCESS_DENIED_RETRY_INTERVAL_MS = 1000;

/** A 5xx other than 500, or a request that got no answer, is sent again at most this many times in a row. */
export const TRANSIENT_MAX_RETRIES = 3;

/**
 * Wait before sending a submit again after a 5xx other than 500 or after no answer at all: random, up to 1 s, then
 * 2 s, then 4 s. Clients that failed together do not all come back at the same moment. The wait
 * never runs past `remainingMs`, the time left in the caller's budget.
 */
export function transientRetryDelayMs(retry: number, remainingMs: number): number {
  return Math.min(Math.random() * 1000 * 2 ** retry, remainingMs);
}

export type SubmitRetryableStatus = 204;

/**
 * Why an error answer may be worth sending again.
 *
 * - `access-denied`: the network answers "access denied" for a handle whose grant it has not seen
 *   yet, the same way it does for a handle the caller may never read. Only the caller knows a grant
 *   is on its way, so this is retried only inside the window the caller asked for (0 by default).
 * - `server-error`: the answer is a 5xx other than 500, with or without an error code in the body.
 *   500 is a fault that sending the request again does not fix. The verify request has the same
 *   rule.
 * - `no-response`: no answer arrived at all, so there is no status. Not a result of classifying a
 *   response; the caller passes it when the request itself failed.
 *
 * The last two are different things with one retry limit: `TRANSIENT_MAX_RETRIES` in a row,
 * counted together.
 */
export type SubmitRetryReason = 'access-denied' | 'server-error' | 'no-response';

export type SubmitResponseClassification =
  | { kind: 'not-ready'; status: 204 }
  | { kind: 'parse-json' }
  | {
      kind: 'http-error';
      status: number;
      /** Set when sending the same request again may succeed. Without it the error is final. */
      retryReason?: SubmitRetryReason;
      cofheErrorCode: CofheErrorCode;
      apiErrorCode?: string;
      errorMessage: string;
      hint?: string;
    };

export function normalizeAccessDeniedRetryTimeoutMs(params: {
  timeoutMs: number | undefined;
  operationLabel: string;
  errorCode: CofheErrorCode;
}): number {
  const { timeoutMs, operationLabel, errorCode } = params;

  if (timeoutMs === undefined) return DEFAULT_ACCESS_DENIED_RETRY_TIMEOUT_MS;

  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    throw new CofheError({
      code: errorCode,
      message: `${operationLabel} submit access-denied retry timeout must be a finite number greater than or equal to 0`,
      context: {
        timeoutMs,
      },
    });
  }

  return timeoutMs;
}

function submitRetryReason(status: number, apiErrorCode: string | undefined): SubmitRetryReason | undefined {
  if (apiErrorCode === 'acp_denied' || apiErrorCode === 'not_publicly_allowed') return 'access-denied';
  if (status > 500 && status < 600) return 'server-error';
  return undefined;
}

/**
 * The wait before a submit is sent again after an error, or `undefined` when the error is final:
 * it has no retry reason, or the limit for its reason is used up.
 *
 * - `access-denied`: a fixed wait, while inside the caller's window.
 * - `server-error`, `no-response`: a random wait, at most `TRANSIENT_MAX_RETRIES` times in a row and never past
 *   the overall time budget.
 */
export function submitErrorRetryDelayMs(params: {
  reason: SubmitRetryReason | undefined;
  elapsedMs: number;
  overallTimeoutMs: number;
  accessDeniedRetryTimeoutMs: number;
  transientRetries: number;
}): number | undefined {
  const { reason, elapsedMs, overallTimeoutMs, accessDeniedRetryTimeoutMs, transientRetries } = params;

  if (reason === 'access-denied') {
    const insideWindow = accessDeniedRetryTimeoutMs > 0 && elapsedMs <= accessDeniedRetryTimeoutMs;
    return insideWindow ? ACCESS_DENIED_RETRY_INTERVAL_MS : undefined;
  }

  if (reason === 'server-error' || reason === 'no-response') {
    if (transientRetries >= TRANSIENT_MAX_RETRIES || elapsedMs >= overallTimeoutMs) return undefined;
    return transientRetryDelayMs(transientRetries, overallTimeoutMs - elapsedMs);
  }

  return undefined;
}

/**
 * Classifies a submit (POST) response by what it is: a bodyless 204 (result not ready), a 200 to be
 * JSON-parsed, or an error carrying the CofheErrorCode mapped from the body's error code. An error
 * is final unless it has a `retryReason`. A 404 is final like most error statuses.
 */
export async function classifySubmitResponse(params: {
  response: Response;
  fallbackErrorCode: CofheErrorCode;
}): Promise<SubmitResponseClassification> {
  const { response, fallbackErrorCode } = params;

  // 204 is documented bodyless — never touch response.json() for it.
  if (response.status === 204) {
    return { kind: 'not-ready', status: 204 };
  }

  if (response.ok) {
    return { kind: 'parse-json' };
  }

  const { apiErrorCode, errorMessage } = await parseApiErrorResponseBody(response);

  const cofheErrorCode = mapApiErrorCodeToCofheErrorCode(apiErrorCode, fallbackErrorCode);

  return {
    kind: 'http-error',
    status: response.status,
    retryReason: submitRetryReason(response.status, apiErrorCode),
    cofheErrorCode,
    apiErrorCode,
    errorMessage,
    // `ct_not_found` (sent with a 404) means the network has no ciphertext for a handle the caller
    // may read. That is a fault on the network side, not a handle that needs more time.
    hint:
      cofheErrorCode === CofheErrorCode.CtNotFound
        ? 'The network has no ciphertext for this handle. Waiting does not help; check the chain and environment the handle belongs to.'
        : undefined,
  };
}

export function throwIfSubmitRetryTimedOut(params: {
  operationLabel: string;
  errorCode: CofheErrorCode;
  status: SubmitRetryableStatus;
  elapsedMs: number;
  overallTimeoutMs: number;
  thresholdNetworkUrl: string;
  body: unknown;
  attemptIndex: number;
}): void {
  const { operationLabel, errorCode, status, elapsedMs, overallTimeoutMs, thresholdNetworkUrl, body, attemptIndex } =
    params;

  if (elapsedMs >= overallTimeoutMs) {
    throw new CofheError({
      code: errorCode,
      message: `${operationLabel} result was not ready after retrying for ${overallTimeoutMs}ms`,
      hint: 'The network kept answering that the result is not ready yet. Try again later.',
      context: {
        thresholdNetworkUrl,
        body,
        attemptIndex,
        timeoutMs: overallTimeoutMs,
        status,
      },
    });
  }
}

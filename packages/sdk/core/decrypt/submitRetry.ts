import { cofheFetch } from '../debug.js';
import { CofheError, CofheErrorCode } from '../error.js';
import { type DecryptEndpoint, type DecryptPollCallbackFunction } from '../types.js';
import { sleep } from '../utils.js';
import { mapApiErrorCodeToCofheErrorCode, parseApiErrorResponseBody } from './apiError.js';

/** Total time for one submit, across all its waits and retries. */
const SUBMIT_TIMEOUT_MS = 5 * 60 * 1000;

/** What differs between the two endpoints, apart from the request body and how a result is parsed. */
const ENDPOINTS: Record<DecryptEndpoint, { label: string; errorCode: CofheErrorCode }> = {
  decrypt: { label: 'decrypt', errorCode: CofheErrorCode.DecryptFailed },
  sealoutput: { label: 'sealOutput', errorCode: CofheErrorCode.SealOutputFailed },
};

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

/** A request that got a temporary server error, or no answer, is sent again at most this many times in a row. */
export const TRANSIENT_MAX_RETRIES = 3;

/**
 * Wait before sending a submit again after a temporary server error or after no answer at all: random, up to 1 s, then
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
 * - `server-temporary-error`: the answer is a 5xx other than 500 and its body has no error code of
 *   the API. Such an answer comes from what stands in front of the network (a load balancer while
 *   the service restarts), not from the network itself. The network says "send it again" with a
 *   204, and every error it sends has a code; some of its coded 502s are refusals that a resend does
 *   not change (`commitment_mismatch`), so an answer with a code is never retried for this reason.
 * - `no-response`: no answer arrived at all, so there is no status and no error answer to read.
 *   The caller passes it when the request itself failed.
 *
 * The last two are different things with one retry limit: `TRANSIENT_MAX_RETRIES` in a row,
 * counted together.
 */
export type SubmitRetryReason = 'access-denied' | 'server-temporary-error' | 'no-response';

/** An error answer to a submit, read into the parts the SDK reports. */
export type SubmitError = {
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
  // An error code means the network itself answered, and it marks what is retryable with a 204.
  if (apiErrorCode !== undefined) return undefined;
  // 500 is a fault that sending the request again does not fix.
  if (status > 500 && status < 600) return 'server-temporary-error';
  return undefined;
}

/**
 * The wait before a submit is sent again after an error, or `undefined` when the error is final:
 * it has no retry reason, or the limit for its reason is used up.
 *
 * - `access-denied`: a fixed wait, while inside the caller's window.
 * - `server-temporary-error`, `no-response`: a random wait, at most `TRANSIENT_MAX_RETRIES` times in a row and never past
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

  if (reason === 'server-temporary-error' || reason === 'no-response') {
    if (transientRetries >= TRANSIENT_MAX_RETRIES || elapsedMs >= overallTimeoutMs) return undefined;
    return transientRetryDelayMs(transientRetries, overallTimeoutMs - elapsedMs);
  }

  return undefined;
}

/**
 * Reads an error answer to a submit: the status, the API's error code from the body, the
 * CofheErrorCode it maps to (`fallbackErrorCode` when the body has no known code), and the reason
 * it may be sent again, if there is one.
 */
export async function readSubmitError(response: Response, fallbackErrorCode: CofheErrorCode): Promise<SubmitError> {
  const { apiErrorCode, errorMessage } = await parseApiErrorResponseBody(response);
  const cofheErrorCode = mapApiErrorCodeToCofheErrorCode(apiErrorCode, fallbackErrorCode);

  return {
    status: response.status,
    retryReason: submitRetryReason(response.status, apiErrorCode),
    cofheErrorCode,
    apiErrorCode,
    errorMessage,
    // `ct_not_found` means the network has no ciphertext for a handle the caller may read. That is
    // a fault on the network side, not a handle that needs more time.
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

/**
 * Sends a decrypt or sealoutput request to the Threshold Network and resolves to its result.
 *
 * The network answers in the request's own response, so the same request is sent again until it
 * carries the result:
 *
 * - 204: the result is not ready yet. Wait and send again, until the time budget is used up.
 * - an error status: send again when the error has a retry reason and its limit allows it (see
 *   `SubmitRetryReason`); otherwise fail with the error the network gave.
 * - no answer at all: send again a few times, then fail.
 * - anything else: the result, handed to `parseResult`.
 *
 * `onPoll` is called before every wait.
 */
export async function submitUntilResult<T>(params: {
  endpoint: DecryptEndpoint;
  thresholdNetworkUrl: string;
  body: unknown;
  accessDeniedRetryTimeoutMs: number | undefined;
  onPoll?: DecryptPollCallbackFunction;
  /** Turns the JSON of a 200 into the result, or throws when it is not a valid one. */
  parseResult: (json: unknown) => T;
}): Promise<T> {
  const { endpoint, thresholdNetworkUrl, body, onPoll, parseResult } = params;
  const { label, errorCode } = ENDPOINTS[endpoint];
  const accessDeniedRetryTimeoutMs = normalizeAccessDeniedRetryTimeoutMs({
    timeoutMs: params.accessDeniedRetryTimeoutMs,
    operationLabel: label,
    errorCode,
  });

  const startedAt = Date.now();
  let attemptIndex = 0;
  // Only a 204 ends the shorter first wait; a retry after an error has its own wait.
  let firstNotReadyWait = true;
  // Retries in a row after a temporary server error or after no answer at all, counted together. Any
  // other answer starts the count again.
  let transientRetries = 0;

  /** The wait before the request is sent again for `reason`, or `undefined` when the error is final. */
  const retryDelayMsFor = (reason: SubmitRetryReason | undefined): number | undefined =>
    submitErrorRetryDelayMs({
      reason,
      elapsedMs: Date.now() - startedAt,
      overallTimeoutMs: SUBMIT_TIMEOUT_MS,
      accessDeniedRetryTimeoutMs,
      transientRetries,
    });

  /** Reports the wait to `onPoll`, sleeps for it, and counts the attempt. */
  const sleepBeforeNextAttempt = async (delayMs: number): Promise<void> => {
    onPoll?.({
      operation: endpoint,
      requestId: '',
      attemptIndex,
      elapsedMs: Date.now() - startedAt,
      intervalMs: delayMs,
      timeoutMs: SUBMIT_TIMEOUT_MS,
    });
    await sleep(delayMs);
    attemptIndex += 1;
  };

  for (;;) {
    let response: Response;
    try {
      response = await cofheFetch(`${thresholdNetworkUrl}/v2/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      // No answer arrived. `fetch` fails the same way for a dropped connection, a malformed URL and a
      // CORS block, so all three are retried. Only the first can recover; the other two end in the
      // same error a few seconds later.
      const retryDelayMs = retryDelayMsFor('no-response');
      if (retryDelayMs !== undefined) {
        await sleepBeforeNextAttempt(retryDelayMs);
        transientRetries += 1;
        continue;
      }

      throw new CofheError({
        code: errorCode,
        message: `${label} request failed`,
        hint: 'Ensure the threshold network URL is valid and reachable.',
        cause: e instanceof Error ? e : undefined,
        context: { thresholdNetworkUrl, body, attemptIndex },
      });
    }

    // 204: the result is not ready yet. The answer has no body.
    if (response.status === 204) {
      const elapsedMs = Date.now() - startedAt;
      throwIfSubmitRetryTimedOut({
        operationLabel: label,
        errorCode,
        status: 204,
        elapsedMs,
        overallTimeoutMs: SUBMIT_TIMEOUT_MS,
        thresholdNetworkUrl,
        body,
        attemptIndex,
      });

      await sleepBeforeNextAttempt(submitRetryDelayMs(firstNotReadyWait, SUBMIT_TIMEOUT_MS - elapsedMs));
      firstNotReadyWait = false;
      transientRetries = 0;
      continue;
    }

    if (!response.ok) {
      const error = await readSubmitError(response, errorCode);
      const retryDelayMs = retryDelayMsFor(error.retryReason);
      if (retryDelayMs !== undefined) {
        await sleepBeforeNextAttempt(retryDelayMs);
        transientRetries = error.retryReason === 'server-temporary-error' ? transientRetries + 1 : 0;
        continue;
      }

      throw new CofheError({
        code: error.cofheErrorCode,
        apiErrorCode: error.apiErrorCode,
        httpStatus: error.status,
        message: `${label} request failed: ${error.errorMessage}`,
        hint: error.hint ?? 'Check the threshold network URL and request parameters.',
        context: { thresholdNetworkUrl, status: error.status, body, attemptIndex },
      });
    }

    // 200: the result.
    let json: unknown;
    try {
      json = (await response.json()) as unknown;
    } catch (e) {
      throw new CofheError({
        code: errorCode,
        message: `Failed to parse ${label} submit response`,
        cause: e instanceof Error ? e : undefined,
        context: { thresholdNetworkUrl, body, attemptIndex },
      });
    }
    return parseResult(json);
  }
}

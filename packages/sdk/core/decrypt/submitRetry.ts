import { CofheError, CofheErrorCode } from '../error.js';
import { cofheRequest, sleepOrAbort } from '../request.js';
import { type DecryptEndpoint, type DecryptPollCallbackFunction } from '../types.js';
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

export type SubmitRetryableStatus = 204;

export type SubmitResponseClassification =
  | { kind: 'retryable'; status: 204 }
  | { kind: 'parse-json' }
  | {
      kind: 'fatal-http';
      status: number;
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

/**
 * The network answers "access denied" for a handle whose grant it has not seen yet, the same
 * way it does for a handle the caller may never read. Only the caller knows a grant is on its
 * way, so this is retried only inside the window the caller asked for (0 by default).
 */
export function shouldRetryAccessDenied(params: {
  apiErrorCode: string | undefined;
  elapsedMs: number;
  accessDeniedRetryTimeoutMs: number;
}): boolean {
  const { apiErrorCode, elapsedMs, accessDeniedRetryTimeoutMs } = params;
  if (apiErrorCode !== 'acp_denied' && apiErrorCode !== 'not_publicly_allowed') return false;
  return elapsedMs <= accessDeniedRetryTimeoutMs && accessDeniedRetryTimeoutMs > 0;
}

/**
 * Classifies a submit (POST) response into: bodyless-retryable 204, a 200 to be JSON-parsed, or a
 * fatal error carrying the CofheErrorCode mapped from the body's error code. A 404 is fatal like
 * any other error status.
 */
export async function classifySubmitResponse(params: {
  response: Response;
  fallbackErrorCode: CofheErrorCode;
}): Promise<SubmitResponseClassification> {
  const { response, fallbackErrorCode } = params;

  // 204 is documented bodyless — never touch response.json() for it.
  if (response.status === 204) {
    return { kind: 'retryable', status: 204 };
  }

  if (response.ok) {
    return { kind: 'parse-json' };
  }

  const { apiErrorCode, errorMessage } = await parseApiErrorResponseBody(response);

  const cofheErrorCode = mapApiErrorCodeToCofheErrorCode(apiErrorCode, fallbackErrorCode);

  return {
    kind: 'fatal-http',
    status: response.status,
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

/** What a threshold-network submit is, for the one loop both endpoints share. */
export type SubmitWithRetryParams<T> = {
  /** The endpoint, as reported to `onPoll` and to the request interceptors. */
  operation: DecryptEndpoint;
  /** The endpoint as it is spelled in error messages. */
  operationLabel: string;
  /** The error code of a failure the network gave no code of its own for. */
  errorCode: CofheErrorCode;
  thresholdNetworkUrl: string;
  body: unknown;
  /** No retry starts after this long. */
  overallTimeoutMs: number;
  accessDeniedRetryTimeoutMs: number;
  onPoll?: DecryptPollCallbackFunction | undefined;
  signal?: AbortSignal | undefined;
  /** Turns the JSON of a 200 into the result, throwing for a body of the wrong shape. */
  parse: (json: unknown) => T;
};

/**
 * Posts a decrypt or sealoutput request until the network answers with a result.
 *
 * A 204 (not ready yet) is retried until `overallTimeoutMs`; an access denial is retried inside
 * the window the caller asked for; every other error status is final. The network answers in the
 * response to the submit itself, so there is no separate request to poll.
 */
export async function submitWithRetry<T>(params: SubmitWithRetryParams<T>): Promise<T> {
  const {
    operation,
    operationLabel,
    errorCode,
    thresholdNetworkUrl,
    body,
    overallTimeoutMs,
    accessDeniedRetryTimeoutMs,
    onPoll,
    signal,
    parse,
  } = params;

  const startedAt = Date.now();
  const url = `${thresholdNetworkUrl}/v2/${operation}`;
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };

  type Answer = { kind: 'result'; json: unknown } | Exclude<SubmitResponseClassification, { kind: 'parse-json' }>;

  // Only a 204 ends the shorter first wait; an access-denied retry has its own fixed interval.
  let firstNotReadyWait = true;

  for (let attemptIndex = 0; ; attemptIndex++) {
    const context = { thresholdNetworkUrl, body, attemptIndex };

    let answer: Answer;
    try {
      answer = await cofheRequest(url, init, { op: operation, signal }, async (response): Promise<Answer> => {
        const classification = await classifySubmitResponse({ response, fallbackErrorCode: errorCode });
        if (classification.kind !== 'parse-json') return classification;

        try {
          const json: unknown = await response.json();
          return { kind: 'result', json };
        } catch (e) {
          throw new CofheError({
            code: errorCode,
            message: `Failed to parse ${operationLabel} submit response`,
            cause: e instanceof Error ? e : undefined,
            context,
          });
        }
      });
    } catch (e) {
      // `fromError` passes a CofheError through unchanged: an abort and a body that would not parse
      // already are the error to report. Anything else (no answer from the network) is wrapped as
      // this operation's failure, with what was thrown as its cause. It tells the two apart with
      // `isCofheError`, not `instanceof`, so a CofheError of another copy of the SDK passes too.
      throw CofheError.fromError(e, {
        code: errorCode,
        message: `${operationLabel} request failed`,
        hint: 'Ensure the threshold network URL is valid and reachable.',
        context,
      });
    }

    if (answer.kind === 'result') return parse(answer.json);

    const elapsedMs = Date.now() - startedAt;
    let delayMs: number;

    if (answer.kind === 'fatal-http') {
      if (!shouldRetryAccessDenied({ apiErrorCode: answer.apiErrorCode, elapsedMs, accessDeniedRetryTimeoutMs })) {
        throw new CofheError({
          code: answer.cofheErrorCode,
          apiErrorCode: answer.apiErrorCode,
          httpStatus: answer.status,
          message: `${operationLabel} request failed: ${answer.errorMessage}`,
          hint: answer.hint ?? 'Check the threshold network URL and request parameters.',
          context: { ...context, status: answer.status },
        });
      }
      delayMs = ACCESS_DENIED_RETRY_INTERVAL_MS;
    } else {
      throwIfSubmitRetryTimedOut({
        operationLabel,
        errorCode,
        status: answer.status,
        elapsedMs,
        overallTimeoutMs,
        thresholdNetworkUrl,
        body,
        attemptIndex,
      });
      delayMs = submitRetryDelayMs(firstNotReadyWait, overallTimeoutMs - elapsedMs);
      firstNotReadyWait = false;
    }

    onPoll?.({ operation, requestId: '', attemptIndex, elapsedMs, intervalMs: delayMs, timeoutMs: overallTimeoutMs });
    await sleepOrAbort(delayMs, signal, operation);
  }
}

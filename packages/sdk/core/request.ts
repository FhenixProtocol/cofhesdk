import { cofheFetch, type CofheRequestContext } from './debug.js';
import { CofheError, CofheErrorCode } from './error.js';

// The one way the SDK talks to a CoFHE service, and the one place a caller's AbortSignal is
// honoured. Keep this file free of any import of `config.ts`: the proving worker reaches it
// through `fetchKeys.ts`, and `config.ts` imports `zod`.

/**
 * The cause of an abort error. `controller.abort(reason)` takes any value: an Error is kept, and
 * any other value becomes the message of one.
 *
 * There is no cause for a reason that is missing (an old runtime leaves `signal.reason` unset) or
 * that cannot be turned into text (an object without a prototype). Building the abort error must
 * never throw: it is built inside the abort listener, where a throw would leave the operation
 * neither rejected nor stopped.
 */
const abortCause = (reason: unknown): Error | undefined => {
  if (reason instanceof Error) return reason;
  if (reason === undefined) return undefined;
  try {
    return new Error(String(reason));
  } catch {
    return undefined;
  }
};

const abortedError = (signal: AbortSignal, op: string): CofheError => {
  const reason: unknown = signal.reason;
  // `AbortSignal.timeout(ms)` aborts with a TimeoutError: the same signal bounds and cancels.
  const timedOut = reason instanceof Error && reason.name === 'TimeoutError';
  return new CofheError({
    code: CofheErrorCode.RequestAborted,
    message: timedOut ? `${op} timed out` : `${op} was aborted`,
    hint: timedOut
      ? 'The AbortSignal passed to setAbortSignal(...) timed out. Give it more time, or retry.'
      : 'The AbortSignal passed to setAbortSignal(...) was aborted.',
    cause: abortCause(reason),
    context: { op, timedOut },
  });
};

/**
 * Throws `REQUEST_ABORTED` when `signal` is already aborted. Call it before a step that cannot
 * be interrupted, so an aborted operation stops at the next step instead of running to the end.
 */
export function throwIfAborted(signal: AbortSignal | undefined, op: string): void {
  if (signal?.aborted) throw abortedError(signal, op);
}

/**
 * Starts `work` and resolves or rejects with it, or rejects with `REQUEST_ABORTED` as soon as
 * `signal` aborts. Work that is running is not stopped: use it for work that has no abort of its
 * own (a proof in a worker), to release the caller.
 *
 * `work` is a function so that nothing is started for a signal that is already aborted. Work
 * started then would have nobody waiting for it, and its failure would be an unhandled rejection.
 */
export function raceAbort<T>(work: () => Promise<T>, signal: AbortSignal | undefined, op: string): Promise<T> {
  if (!signal) return work();
  if (signal.aborted) return Promise.reject(abortedError(signal, op));

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortedError(signal, op));
    signal.addEventListener('abort', onAbort, { once: true });
    work()
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** `setTimeout` as a promise that rejects with `REQUEST_ABORTED` if `signal` aborts first. */
export function sleepOrAbort(ms: number, signal: AbortSignal | undefined, op: string): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, ms));
  if (signal.aborted) return Promise.reject(abortedError(signal, op));

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortedError(signal, op));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Sends one request and hands the response to `read`. The signal covers both: aborting while the
 * body is still arriving (a key download is megabytes) rejects as well.
 *
 * An abort rejects with `REQUEST_ABORTED`. Any other failure of the request rejects with what
 * `fetch` threw, for the caller to wrap in the error of its own operation.
 */
export async function cofheRequest<T>(
  url: string,
  init: RequestInit,
  ctx: CofheRequestContext & { signal?: AbortSignal | undefined },
  read: (response: Response) => Promise<T> | T
): Promise<T> {
  const { signal, ...requestContext } = ctx;
  throwIfAborted(signal, requestContext.op);

  try {
    const response = await cofheFetch(url, signal ? { ...init, signal } : init, requestContext);
    return await read(response);
  } catch (error) {
    // fetch rejects with the signal's reason or an AbortError, depending on the runtime. Either
    // way an aborted signal is the cause, so the caller gets one error to branch on.
    if (signal?.aborted) throw abortedError(signal, requestContext.op);
    throw error;
  }
}

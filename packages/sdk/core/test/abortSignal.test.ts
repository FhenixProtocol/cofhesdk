import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tnDecryptV2 } from '../decrypt/tnDecryptV2';
import { tnSealOutputV2 } from '../decrypt/tnSealOutputV2';
import { zkVerifyBatch } from '../encrypt/zkPackProveVerify';
import { CofheErrorCode } from '../error';
import { fetchKeysFromUrl } from '../fetchKeys';
import { cofheRequest, raceAbort, sleepOrAbort, throwIfAborted } from '../request';

const aborted = (extra: Record<string, unknown> = {}) =>
  expect.objectContaining({ code: CofheErrorCode.RequestAborted, ...extra });

/** A fetch that never answers, and rejects the way fetch does when its signal aborts. */
const hangingFetch = () =>
  vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })
  );

const HANDLE = (0xabcn << 16n) | (5n << 8n);
const ACP = { issuer: '0x00000000000000000000000000000000000000aa' } as never;

describe('request helpers', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('throwIfAborted throws only for an aborted signal', () => {
    const controller = new AbortController();

    expect(() => throwIfAborted(undefined, 'decrypt')).not.toThrow();
    expect(() => throwIfAborted(controller.signal, 'decrypt')).not.toThrow();
    controller.abort();
    expect(() => throwIfAborted(controller.signal, 'decrypt')).toThrowError(aborted());
  });

  it('tells a timeout from a cancellation', async () => {
    const cancelled = new AbortController();
    cancelled.abort();
    expect(() => throwIfAborted(cancelled.signal, 'decrypt')).toThrowError(
      aborted({ context: { op: 'decrypt', timedOut: false } })
    );

    const timedOut = AbortSignal.timeout(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(() => throwIfAborted(timedOut, 'decrypt')).toThrowError(
      aborted({ context: { op: 'decrypt', timedOut: true } })
    );
  });

  it('sleepOrAbort ends the wait when the signal aborts', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const wait = sleepOrAbort(60_000, controller.signal, 'decrypt');
    const assertion = expect(wait).rejects.toEqual(aborted());

    controller.abort();
    await assertion;
    // The timer went with it: nothing is left to keep a process alive.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('raceAbort releases the caller and leaves the work running', async () => {
    const controller = new AbortController();
    let finish!: (value: string) => void;
    const work = new Promise<string>((resolve) => (finish = resolve));

    const assertion = expect(raceAbort(work, controller.signal, 'encrypt')).rejects.toEqual(aborted());
    controller.abort();
    await assertion;

    finish('done');
    await expect(work).resolves.toBe('done');
  });

  it('cofheRequest covers the body, not only the headers', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}'))
    );

    const pending = cofheRequest(
      'http://service.local',
      { method: 'POST' },
      { op: 'fetchKeys', signal: controller.signal },
      async () => {
        controller.abort();
        throw new Error('the body stream failed because it was aborted');
      }
    );

    await expect(pending).rejects.toEqual(aborted());
  });

  it('cofheRequest passes a failure that is not an abort through unchanged', async () => {
    const failure = new TypeError('fetch failed');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw failure;
      })
    );

    await expect(
      cofheRequest('http://service.local', {}, { op: 'decrypt', signal: new AbortController().signal }, (r) => r)
    ).rejects.toBe(failure);
  });
});

describe('aborting an operation', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = hangingFetch();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const decrypt = (signal: AbortSignal) =>
    tnDecryptV2({ ctHash: HANDLE, chainId: 1, acp: null, thresholdNetworkUrl: 'http://tn.local', signal });

  it('cancels a decrypt request in flight', async () => {
    const controller = new AbortController();
    const assertion = expect(decrypt(controller.signal)).rejects.toEqual(aborted());

    controller.abort();
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('ends the wait between two decrypt retries', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    const controller = new AbortController();
    const assertion = expect(decrypt(controller.signal)).rejects.toEqual(aborted());

    // The 204 has been read and the retry wait has started.
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await assertion;

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for a signal that is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(decrypt(controller.signal)).rejects.toEqual(aborted());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cancels a sealoutput request in flight', async () => {
    const controller = new AbortController();
    const assertion = expect(
      tnSealOutputV2({
        ctHash: HANDLE,
        chainId: 1,
        acp: ACP,
        thresholdNetworkUrl: 'http://tn.local',
        signal: controller.signal,
      })
    ).rejects.toEqual(aborted());

    controller.abort();
    await assertion;
  });

  const verify = (signal: AbortSignal) =>
    zkVerifyBatch(
      'http://verifier.local',
      new Uint8Array([1]),
      '0x00000000000000000000000000000000000000aa',
      0,
      11155111,
      '0x00000000000000000000000000000000000000bb',
      signal
    );

  it('cancels a verifier request in flight, as REQUEST_ABORTED and not as ZK_VERIFY_FAILED', async () => {
    const controller = new AbortController();
    const assertion = expect(verify(controller.signal)).rejects.toEqual(aborted());

    controller.abort();
    await assertion;
    // An abort is not a temporary failure: it is not retried.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ends the wait before a verifier retry', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    fetchMock.mockImplementation(async () => new Response('busy', { status: 503 }));
    const controller = new AbortController();
    const assertion = expect(verify(controller.signal)).rejects.toEqual(aborted());

    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await assertion;

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('cancels a key download', async () => {
    const controller = new AbortController();
    const accept = () => {};
    const assertion = expect(
      fetchKeysFromUrl('http://cofhe.local', 1, 0, accept, accept, null, controller.signal)
    ).rejects.toEqual(aborted());

    controller.abort();
    await assertion;
  });
});

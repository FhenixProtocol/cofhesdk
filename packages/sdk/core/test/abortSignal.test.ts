import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeFunctionResult, zeroAddress } from 'viem';
import { hardhat } from 'viem/chains';
import { ACPUtils } from '@/acps';
import { createCofheConfigBase } from '../config';
import { DecryptForTxBuilder } from '../decrypt/decryptForTxBuilder';
import { DecryptForViewBuilder } from '../decrypt/decryptForViewBuilder';
import { MockThresholdNetworkAbi } from '../decrypt/MockThresholdNetworkAbi';
import { tnDecryptV2 } from '../decrypt/tnDecryptV2';
import { tnSealOutputV2 } from '../decrypt/tnSealOutputV2';
import { EncryptInputsBuilder } from '../encrypt/encryptInputsBuilder';
import { MockZkVerifierAbi } from '../encrypt/MockZkVerifierAbi';
import { zkVerifyBatch, type ZkBuilderAndCrsGenerator } from '../encrypt/zkPackProveVerify';
import { CofheErrorCode } from '../error';
import { fetchKeysFromUrl } from '../fetchKeys';
import { cofheRequest, raceAbort, sleepOrAbort, throwIfAborted } from '../request';
import { Encryptable, EncryptStep, FheTypes } from '../types';
import { fakeMocksNode } from './fakeMocksNode';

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

  it('keeps the reason of the abort as the cause, also a reason that is not an Error', () => {
    const reason = new Error('route changed');
    const withError = new AbortController();
    withError.abort(reason);
    expect(() => throwIfAborted(withError.signal, 'decrypt')).toThrowError(expect.objectContaining({ cause: reason }));

    const withText = new AbortController();
    withText.abort('user left the page');
    expect(() => throwIfAborted(withText.signal, 'decrypt')).toThrowError(
      expect.objectContaining({ cause: expect.objectContaining({ message: 'user left the page' }) })
    );
  });

  // Building the abort error must not throw: it is built inside the abort listener.
  const withoutPrototype: unknown = Object.create(null);

  it.each([
    ['an object without a prototype', withoutPrototype],
    [
      'an object whose toString throws',
      {
        toString() {
          throw new Error('boom');
        },
      },
    ],
  ])('still rejects with REQUEST_ABORTED, without a cause, for a reason that is %s', async (_what, reason) => {
    const controller = new AbortController();
    const pending = sleepOrAbort(60_000, controller.signal, 'decrypt');
    controller.abort(reason);

    const error: unknown = await pending.catch((e: unknown) => e);
    expect(error).toEqual(aborted({ context: { op: 'decrypt', timedOut: false } }));
    expect(error).toHaveProperty('cause', undefined);
  });

  it('has no cause when the runtime leaves the reason unset', () => {
    const controller = new AbortController();
    controller.abort();
    // What a runtime without `AbortSignal.reason` gives: the signal is aborted and has no reason.
    Object.defineProperty(controller.signal, 'reason', { value: undefined });

    expect(() => throwIfAborted(controller.signal, 'decrypt')).toThrowError(
      expect.objectContaining({ code: CofheErrorCode.RequestAborted, cause: undefined })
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

    const assertion = expect(raceAbort(() => work, controller.signal, 'encrypt')).rejects.toEqual(aborted());
    controller.abort();
    await assertion;

    finish('done');
    await expect(work).resolves.toBe('done');
  });

  it('raceAbort does not start the work for a signal that is already aborted', async () => {
    // Work started here would have nobody waiting for it: its failure would be an unhandled rejection.
    const work = vi.fn(async () => {
      throw new Error('started after the abort');
    });

    await expect(raceAbort(work, AbortSignal.abort(), 'encrypt')).rejects.toEqual(aborted());
    expect(work).not.toHaveBeenCalled();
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

// On hardhat the SDK calls the mock contracts instead of CoFHE, and those calls take no signal.
// Each test aborts while such a call is in flight, with the mock delays at zero so that no
// wait is there to notice it.
describe('aborting an operation on hardhat', () => {
  const ACCOUNT = '0x00000000000000000000000000000000000000aa';
  const SIGNATURE: `0x${string}` = `0x${'11'.repeat(65)}`;
  const config = createCofheConfigBase({ supportedChains: [], mocks: { decryptDelay: 0, encryptDelay: 0 } });

  const decryptForTx = (controller: AbortController, duringCall: () => void) => {
    const node = fakeMocksNode(() => {
      duringCall();
      return encodeFunctionResult({
        abi: MockThresholdNetworkAbi,
        functionName: 'decryptForTxWithoutACP',
        result: [true, '', 7n],
      });
    });
    const pending = new DecryptForTxBuilder({
      config,
      chainId: hardhat.id,
      account: ACCOUNT,
      ctHash: HANDLE,
      _mocksRequestFn: node.request,
    })
      .withoutACP()
      .setAbortSignal(controller.signal)
      .execute();
    return { pending, node };
  };

  it('rejects a decryptForTx aborted during the mock contract call', async () => {
    // Without an abort the same call resolves: the rejection below is the abort's doing.
    await expect(decryptForTx(new AbortController(), () => {}).pending).resolves.toMatchObject({
      decryptedValue: 7n,
    });

    const controller = new AbortController();
    const { pending, node } = decryptForTx(controller, () => controller.abort());

    await expect(pending).rejects.toEqual(aborted({ context: { op: 'decrypt', timedOut: false } }));
    expect(node.request).toHaveBeenCalled();
  });

  const decryptForView = (controller: AbortController, duringCall: () => void) => {
    const node = fakeMocksNode(() => {
      duringCall();
      return encodeFunctionResult({
        abi: MockThresholdNetworkAbi,
        functionName: 'querySealOutput',
        result: [true, '', `0x${'00'.repeat(32)}`],
      });
    });
    // Built by hand, as in decryptBuilders.test.ts: signing reads the ACL's domain over RPC.
    const acp = {
      ...ACPUtils.createSelf({
        name: 'Test Self ACP',
        issuer: ACCOUNT,
        expiration: Math.floor(Date.now() / 1000) + 3600,
      }),
      issuerSignature: SIGNATURE,
      _signedDomain: { name: 'ACL', version: '1', chainId: hardhat.id, verifyingContract: zeroAddress },
    };
    const pending = new DecryptForViewBuilder({
      config,
      chainId: hardhat.id,
      account: ACCOUNT,
      ctHash: HANDLE,
      utype: FheTypes.Uint64,
      _mocksRequestFn: node.request,
    })
      .withACP(acp)
      .setAbortSignal(controller.signal)
      .execute();
    return { pending, node };
  };

  it('rejects a decryptForView aborted during the mock contract call', async () => {
    await expect(decryptForView(new AbortController(), () => {}).pending).resolves.toBeTypeOf('bigint');

    const controller = new AbortController();
    const { pending, node } = decryptForView(controller, () => controller.abort());

    await expect(pending).rejects.toEqual(aborted({ context: { op: 'sealoutput', timedOut: false } }));
    expect(node.request).toHaveBeenCalled();
  });

  const encryptInputs = (controller: AbortController, duringCall: () => void) => {
    // One input is sent, so the mock verifier answers with one hash.
    const node = fakeMocksNode(() => {
      duringCall();
      return encodeFunctionResult({
        abi: MockZkVerifierAbi,
        functionName: 'zkVerifyCalcCtHashesPacked',
        result: [1n],
      });
    });
    const onStep = vi.fn();
    const pending = new EncryptInputsBuilder({
      inputs: [Encryptable.uint64(5n)],
      account: ACCOUNT,
      chainId: hardhat.id,
      config,
      proving: {
        mainThread: {
          tfhePublicKeyDeserializer: vi.fn(),
          compactPkeCrsDeserializer: vi.fn(),
          zkBuilderAndCrsGenerator: vi.fn<ZkBuilderAndCrsGenerator>(),
        },
      },
      keysStorage: undefined,
      _mocksRequestFn: node.request,
    })
      .setConsumingContract('0x00000000000000000000000000000000000000bb')
      .setAbortSignal(controller.signal)
      .onStep(onStep)
      .execute();
    return { pending, node, onStep };
  };

  it('rejects an encryptInputs aborted during the mock contract calls', async () => {
    await expect(encryptInputs(new AbortController(), () => {}).pending).resolves.toHaveLength(2);

    const controller = new AbortController();
    const { pending, node, onStep } = encryptInputs(controller, () => controller.abort());

    await expect(pending).rejects.toEqual(aborted({ context: { op: 'encrypt', timedOut: false } }));
    expect(node.request).toHaveBeenCalled();
    // The Verify step started and did not end.
    const verifyEvents = onStep.mock.calls.filter(([step]) => step === EncryptStep.Verify);
    expect(verifyEvents.map(([, context]) => context.isStart)).toEqual([true]);
  });
});

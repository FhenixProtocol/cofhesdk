import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CofheError, CofheErrorCode, FheTypes } from '@cofhe/sdk';
import { useCofheDecrypt } from './useCofheDecrypt';

type RetryOption = boolean | number | ((failureCount: number, error: Error) => boolean);

const state = vi.hoisted(() => ({
  queryOptions: undefined as Record<string, unknown> | undefined,
  outOfScope: false,
  result: undefined as { isUninitialized: boolean; isOutOfScope: boolean } | undefined,
}));

vi.mock('@/providers', () => ({
  useCofheContext: () => ({ client: {} }),
  useInternalQueryClient: () => ({}),
  useInternalQuery: (options: Record<string, unknown>) => {
    state.queryOptions = options;
    return {};
  },
}));

vi.mock('@/providers/acpDecryptCache', () => ({
  removeDecryptsOfACPs: vi.fn(),
}));

vi.mock('./useCofheACPScope', () => ({
  useCofheEffectiveACP: () => ({ acp: { hash: '0x1', type: 'self' }, isValid: true, scoped: false }),
  isHandleOutOfScope: () => state.outOfScope,
}));

vi.mock('./useCofheConnection', () => ({
  useCofheChainId: () => 11155111,
}));

function Probe({ retry, ctHash = '42' }: { retry?: RetryOption; ctHash?: string }) {
  state.result = useCofheDecrypt(
    { input: { ctHash, utype: FheTypes.Uint8 } },
    retry === undefined ? undefined : { retry }
  );
  return null;
}

describe('useCofheDecrypt', () => {
  it('preserves an explicit retry=false option', () => {
    renderToString(<Probe retry={false} />);

    expect(state.queryOptions?.retry).toBe(false);
  });

  it('preserves a custom retry function', () => {
    const retry = (failureCount: number) => failureCount < 5;
    renderToString(<Probe retry={retry} />);

    expect(state.queryOptions?.retry).toBe(retry);
  });

  it('keeps the default policy when none is provided: 3 retries, none for CofheError', () => {
    renderToString(<Probe />);

    const retry = state.queryOptions?.retry as (failureCount: number, error: Error) => boolean;
    expect(retry(0, new Error('temporary'))).toBe(true);
    expect(retry(3, new Error('temporary'))).toBe(false);
    expect(retry(0, new CofheError({ code: CofheErrorCode.InternalError, message: 'decrypt failed' }))).toBe(false);
  });

  it('sends a decrypt for a non-zero handle the ACP covers, with both flags off', () => {
    state.outOfScope = false;
    renderToString(<Probe />);
    expect(state.queryOptions?.enabled).toBe(true);
    expect(state.result).toMatchObject({ isUninitialized: false, isOutOfScope: false });
  });

  it('reports a zero handle as isUninitialized and sends nothing', () => {
    state.outOfScope = false;
    renderToString(<Probe ctHash="0" />);
    expect(state.queryOptions?.enabled).toBe(false);
    expect(state.result).toMatchObject({ isUninitialized: true, isOutOfScope: false });
  });

  it('reports a handle the snapshot share does not list as isOutOfScope and sends nothing', () => {
    state.outOfScope = true;
    renderToString(<Probe />);
    expect(state.queryOptions?.enabled).toBe(false);
    expect(state.result).toMatchObject({ isUninitialized: false, isOutOfScope: true });
    state.outOfScope = false;
  });
});

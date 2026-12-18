import { type ACPPublic } from '@/acps';
import { CofheError, CofheErrorCode } from '../error';
import { type DecryptPollCallbackFunction } from '../types';
import { normalizeTnSignature, parseDecryptedBytesToBigInt } from './tnDecryptUtils';
import { parseHandle } from '../handle.js';
import { normalizeAccessDeniedRetryTimeoutMs, submitWithRetry } from './submitRetry.js';

const DECRYPT_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes total across submit retries

type DecryptSubmitResponseV2 = {
  request_id: string | null;
  status?: string;
  is_succeed?: boolean;
  decrypted?: number[];
  signature?: string;
  encryption_type?: number;
  error_message?: string | null;
  message?: string;
};

function assertDecryptSubmitResponseV2(value: unknown): DecryptSubmitResponseV2 {
  if (value == null || typeof value !== 'object') {
    throw new CofheError({
      code: CofheErrorCode.DecryptFailed,
      message: 'decrypt submit response must be a JSON object',
      context: {
        value,
      },
    });
  }

  const v = value as Record<string, unknown>;
  if (v.request_id !== null && typeof v.request_id !== 'string') {
    throw new CofheError({
      code: CofheErrorCode.DecryptFailed,
      message: 'decrypt submit response has invalid request_id',
      context: {
        value,
      },
    });
  }

  return {
    request_id: v.request_id ?? null,
    status: typeof v.status === 'string' ? v.status : undefined,
    is_succeed: typeof v.is_succeed === 'boolean' ? v.is_succeed : undefined,
    decrypted: Array.isArray(v.decrypted) ? (v.decrypted as number[]) : undefined,
    signature: typeof v.signature === 'string' ? v.signature : undefined,
    encryption_type: typeof v.encryption_type === 'number' ? v.encryption_type : undefined,
    error_message: typeof v.error_message === 'string' || v.error_message === null ? v.error_message : undefined,
    message: typeof v.message === 'string' ? v.message : undefined,
  };
}

function parseCompletedDecryptResponseV2(params: {
  value: Pick<DecryptSubmitResponseV2, 'decrypted' | 'signature' | 'error_message' | 'is_succeed'>;
  thresholdNetworkUrl: string;
  requestId?: string | null;
}): { decryptedValue: bigint; signature: `0x${string}` } {
  const { value, thresholdNetworkUrl, requestId } = params;

  if (value.is_succeed === false) {
    const errorMessage = value.error_message || 'Unknown error';
    throw new CofheError({
      code: CofheErrorCode.DecryptFailed,
      message: `decrypt request failed: ${errorMessage}`,
      context: {
        thresholdNetworkUrl,
        requestId,
        response: value,
      },
    });
  }

  if (value.error_message) {
    throw new CofheError({
      code: CofheErrorCode.DecryptFailed,
      message: `decrypt request failed: ${value.error_message}`,
      context: {
        thresholdNetworkUrl,
        requestId,
        response: value,
      },
    });
  }

  if (!Array.isArray(value.decrypted)) {
    throw new CofheError({
      code: CofheErrorCode.DecryptReturnedNull,
      message: 'decrypt response missing <decrypted> byte array',
      context: {
        thresholdNetworkUrl,
        requestId,
        response: value,
      },
    });
  }

  const decryptedValue = parseDecryptedBytesToBigInt(value.decrypted);
  const signature = normalizeTnSignature(value.signature);
  return { decryptedValue, signature };
}

/**
 * Asks the threshold network for the plaintext of a handle and the signature a contract verifies
 * it with. `acp: null` asks for a publicly decryptable handle.
 */
export async function tnDecryptV2(params: {
  ctHash: bigint | string;
  chainId: number;
  acp: ACPPublic | null;
  thresholdNetworkUrl: string;
  accessDeniedRetryTimeoutMs?: number;
  onPoll?: DecryptPollCallbackFunction;
  signal?: AbortSignal | undefined;
}): Promise<{ decryptedValue: bigint; signature: `0x${string}` }> {
  const { thresholdNetworkUrl, ctHash, chainId, acp, accessDeniedRetryTimeoutMs, onPoll, signal } = params;

  return submitWithRetry({
    operation: 'decrypt',
    operationLabel: 'decrypt',
    errorCode: CofheErrorCode.DecryptFailed,
    thresholdNetworkUrl,
    body: {
      ct_tempkey: parseHandle(ctHash).wire,
      host_chain_id: chainId,
      ...(acp && { acp }),
    },
    overallTimeoutMs: DECRYPT_TIMEOUT_MS,
    accessDeniedRetryTimeoutMs: normalizeAccessDeniedRetryTimeoutMs({
      timeoutMs: accessDeniedRetryTimeoutMs,
      operationLabel: 'decrypt',
      errorCode: CofheErrorCode.DecryptFailed,
    }),
    onPoll,
    signal,
    parse: (json) => {
      const submitResponse = assertDecryptSubmitResponseV2(json);
      return parseCompletedDecryptResponseV2({
        value: submitResponse,
        thresholdNetworkUrl,
        requestId: submitResponse.request_id,
      });
    },
  });
}

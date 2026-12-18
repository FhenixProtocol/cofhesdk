import { type ACPPublic, type EthEncryptedData } from '@/acps';
import { CofheError, CofheErrorCode } from '../error.js';
import { type DecryptPollCallbackFunction } from '../types.js';
import { parseHandle } from '../handle.js';
import { normalizeAccessDeniedRetryTimeoutMs, submitWithRetry } from './submitRetry.js';

const SEAL_OUTPUT_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes total across submit retries

// V2 API response types
type SealOutputSubmitResponse = {
  request_id: string | null;
  status?: string;
  is_succeed?: boolean;
  sealed?: {
    data: number[];
    public_key: number[];
    nonce: number[];
  };
  sealed_data?: number[];
  ephemeral_public_key?: number[];
  nonce?: number[];
  signature?: string;
  encryption_type?: number;
  error_message?: string | null;
  message?: string;
};

const isByteArray = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255);

/**
 * Narrows the JSON of a 200 to the response type. The body is not trusted: a field of the wrong
 * type is dropped here, so the checks below report it as missing instead of reading into it.
 */
function assertSealOutputSubmitResponse(value: unknown): SealOutputSubmitResponse {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    throw new CofheError({
      code: CofheErrorCode.SealOutputFailed,
      message: 'sealOutput submit response must be a JSON object',
      context: { value },
    });
  }

  const v = value as Record<string, unknown>;
  const sealed = v.sealed as Record<string, unknown> | null | undefined;
  const bytes = (field: unknown) => (isByteArray(field) ? field : undefined);

  return {
    request_id: typeof v.request_id === 'string' ? v.request_id : null,
    is_succeed: typeof v.is_succeed === 'boolean' ? v.is_succeed : undefined,
    sealed:
      sealed != null &&
      typeof sealed === 'object' &&
      isByteArray(sealed.data) &&
      isByteArray(sealed.public_key) &&
      isByteArray(sealed.nonce)
        ? { data: sealed.data, public_key: sealed.public_key, nonce: sealed.nonce }
        : undefined,
    sealed_data: bytes(v.sealed_data),
    ephemeral_public_key: bytes(v.ephemeral_public_key),
    nonce: bytes(v.nonce),
    error_message: typeof v.error_message === 'string' ? v.error_message : undefined,
  };
}

function numberArrayToUint8Array(arr: number[]): Uint8Array {
  return new Uint8Array(arr);
}

/**
 * Converts the sealed data from the API response to EthEncryptedData
 */
function convertSealedData(sealed: SealOutputSubmitResponse['sealed']): EthEncryptedData {
  if (!sealed) {
    throw new CofheError({
      code: CofheErrorCode.SealOutputReturnedNull,
      message: 'Sealed data is missing from the response',
    });
  }

  return {
    data: numberArrayToUint8Array(sealed.data),
    public_key: numberArrayToUint8Array(sealed.public_key),
    nonce: numberArrayToUint8Array(sealed.nonce),
  };
}

function getSealedDataFromSubmitResponse(
  value: SealOutputSubmitResponse
): SealOutputSubmitResponse['sealed'] | undefined {
  if (value.sealed) return value.sealed;

  if (Array.isArray(value.sealed_data) && Array.isArray(value.ephemeral_public_key) && Array.isArray(value.nonce)) {
    return {
      data: value.sealed_data,
      public_key: value.ephemeral_public_key,
      nonce: value.nonce,
    };
  }

  return undefined;
}

function parseCompletedSealOutputResponse(params: {
  value: SealOutputSubmitResponse;
  thresholdNetworkUrl: string;
  requestId?: string | null;
}): EthEncryptedData {
  const { value, thresholdNetworkUrl, requestId } = params;

  if (value.is_succeed === false) {
    const errorMessage = value.error_message || 'Unknown error';
    throw new CofheError({
      code: CofheErrorCode.SealOutputFailed,
      message: `sealOutput request failed: ${errorMessage}`,
      context: {
        thresholdNetworkUrl,
        requestId,
        response: value,
      },
    });
  }

  const sealed = getSealedDataFromSubmitResponse(value);

  if (!sealed) {
    throw new CofheError({
      code: CofheErrorCode.SealOutputReturnedNull,
      message: `sealOutput response has no sealed data`,
      context: {
        thresholdNetworkUrl,
        requestId,
        response: value,
      },
    });
  }

  return convertSealedData(sealed);
}

/**
 * Asks the threshold network for the plaintext of a handle, sealed to the sealing key of `acp`.
 */
export async function tnSealOutputV2(params: {
  ctHash: bigint | string;
  chainId: number;
  acp: ACPPublic;
  thresholdNetworkUrl: string;
  accessDeniedRetryTimeoutMs?: number;
  onPoll?: DecryptPollCallbackFunction;
  signal?: AbortSignal | undefined;
}): Promise<EthEncryptedData> {
  const { thresholdNetworkUrl, ctHash, chainId, acp, accessDeniedRetryTimeoutMs, onPoll, signal } = params;

  return submitWithRetry({
    operation: 'sealoutput',
    operationLabel: 'sealOutput',
    errorCode: CofheErrorCode.SealOutputFailed,
    thresholdNetworkUrl,
    body: {
      ct_tempkey: parseHandle(ctHash).wire,
      host_chain_id: chainId,
      acp,
    },
    overallTimeoutMs: SEAL_OUTPUT_TIMEOUT_MS,
    accessDeniedRetryTimeoutMs: normalizeAccessDeniedRetryTimeoutMs({
      timeoutMs: accessDeniedRetryTimeoutMs,
      operationLabel: 'sealOutput',
      errorCode: CofheErrorCode.SealOutputFailed,
    }),
    onPoll,
    signal,
    parse: (json) => {
      const submitResponse = assertSealOutputSubmitResponse(json);
      return parseCompletedSealOutputResponse({
        value: submitResponse,
        thresholdNetworkUrl,
        requestId: submitResponse.request_id,
      });
    },
  });
}

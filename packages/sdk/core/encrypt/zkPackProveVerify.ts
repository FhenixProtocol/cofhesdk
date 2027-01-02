import { TFHE_RS_ZK_MAX_BITS, TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT } from '../consts';
import { CofheError, CofheErrorCode, isCofheError } from '../error';
import { type EncryptableItem, FheTypes } from '../types';
import { toBigIntOrThrow, validateBigIntInRange, toHexString, hexToBytes, isRecord } from '../utils';
import { cofheRequest, sleepOrAbort } from '../request';
import { parseHandle } from '../handle';

// ===== TYPES =====

/** Which keys a proof is made with: the chain's CoFHE server and the security zone. */
export type KeysTarget = {
  coFheUrl: string;
  chainId: number;
  securityZone: number;
};

/**
 * A worker that makes proofs by itself: it runs its own TFHE, and fetches, validates, stores and
 * keeps the FHE key and the CRS, so the calling thread never handles them. One method per step
 * an encrypt reports. A platform that has such a worker (web) provides it; a failure of any
 * method makes the encrypt fall back to the calling thread.
 */
export type ProvingWorker = {
  /** Starts TFHE in the worker. Resolves with false when it was already started. */
  initTfhe(): Promise<{ tfheInitializationExecuted: boolean }>;
  /** Makes sure the worker holds the keys for `target`, downloading them when it has none stored. */
  fetchKeys(target: KeysTarget): Promise<{ fheKeyFetchedFromCoFHE: boolean; crsFetchedFromCoFHE: boolean }>;
  /** Packs `items` and proves them with the keys for `target`. Resolves with the serialized proven list. */
  prove(target: KeysTarget, items: EncryptableItem[], metadata: Uint8Array): Promise<Uint8Array>;
};

export type VerifyBatchOutputRaw = {
  ct_hash: string;
  ct_type: number;
};

export type VerifyBatchResultRaw = {
  ciphertexts: VerifyBatchOutputRaw[];
  signature: string;
  recid: number;
};

export type VerifyBatchResult = {
  outputs: VerifyBatchOutputRaw[];
  signature: `0x${string}`;
};

export type ZkProvenCiphertextList = {
  safe_serialize(serialized_size_limit: bigint): Uint8Array;
};

export type ZkCompactPkeCrs = {
  free(): void;
  safe_serialize(serialized_size_limit: bigint): Uint8Array;
};

export type ZkCiphertextListBuilder = {
  push_boolean(data: boolean): void;
  push_u8(data: number): void;
  push_u16(data: number): void;
  push_u32(data: number): void;
  push_u64(data: bigint): void;
  push_u128(data: bigint): void;
  push_u160(data: bigint): void;
  build_with_proof_packed(
    crs: ZkCompactPkeCrs,
    metadata: Uint8Array,
    computeLoad: 1 // ZkComputeLoad.Verify
  ): ZkProvenCiphertextList;
};

export type ZkBuilderAndCrsGenerator = (
  fhe: string,
  crs: string
) => { zkBuilder: ZkCiphertextListBuilder; zkCrs: ZkCompactPkeCrs };

// ===== CONSTANTS =====

export const MAX_UINT8: bigint = 255n;
export const MAX_UINT16: bigint = 65535n;
export const MAX_UINT32: bigint = 4294967295n;
export const MAX_UINT64: bigint = 18446744073709551615n; // 2^64 - 1
export const MAX_UINT128: bigint = 340282366920938463463374607431768211455n; // 2^128 - 1
export const MAX_UINT256: bigint = 115792089237316195423570985008687907853269984665640564039457584007913129640319n; // 2^256 - 1
export const MAX_UINT160: bigint = 1461501637330902918203684832716283019655932542975n; // 2^160 - 1

// ===== CORE FUNCTIONS =====

export const zkPack = (items: EncryptableItem[], builder: ZkCiphertextListBuilder): ZkCiphertextListBuilder => {
  // The verifier rejects a batch with zero ciphertexts (400), so fail before proving it
  if (items.length === 0) {
    throw new CofheError({
      code: CofheErrorCode.ZkPackFailed,
      message: 'No items to encrypt',
      hint: 'Pass at least one Encryptable to encryptInputs',
    });
  }

  let totalBits = 0;
  for (const item of items) {
    // Read here, as what it is at run time: in the `default` below the type of `item` is `never`.
    const utype: unknown = item.utype;

    switch (item.utype) {
      case FheTypes.Bool: {
        builder.push_boolean(item.data);
        totalBits += 1;
        break;
      }
      case FheTypes.Uint8: {
        const bint = toBigIntOrThrow(item.data);
        validateBigIntInRange(bint, MAX_UINT8);
        builder.push_u8(parseInt(bint.toString()));
        totalBits += 8;
        break;
      }
      case FheTypes.Uint16: {
        const bint = toBigIntOrThrow(item.data);
        validateBigIntInRange(bint, MAX_UINT16);
        builder.push_u16(parseInt(bint.toString()));
        totalBits += 16;
        break;
      }
      case FheTypes.Uint32: {
        const bint = toBigIntOrThrow(item.data);
        validateBigIntInRange(bint, MAX_UINT32);
        builder.push_u32(parseInt(bint.toString()));
        totalBits += 32;
        break;
      }
      case FheTypes.Uint64: {
        const bint = toBigIntOrThrow(item.data);
        validateBigIntInRange(bint, MAX_UINT64);
        builder.push_u64(bint);
        totalBits += 64;
        break;
      }
      case FheTypes.Uint128: {
        const bint = toBigIntOrThrow(item.data);
        validateBigIntInRange(bint, MAX_UINT128);
        builder.push_u128(bint);
        totalBits += 128;
        break;
      }
      // [U256-DISABLED]
      // case FheTypes.Uint256: {
      //   const bint = toBigIntOrThrow(item.data);
      //   validateBigIntInRange(bint, MAX_UINT256);
      //   builder.push_u256(bint);
      //   totalBits += 256;
      //   break;
      // }
      case FheTypes.Uint160: {
        const bint = toBigIntOrThrow(item.data);
        validateBigIntInRange(bint, MAX_UINT160);
        builder.push_u160(bint);
        totalBits += 160;
        break;
      }
      default: {
        throw new CofheError({
          code: CofheErrorCode.ZkPackFailed,
          message: `Invalid utype: ${String(utype)}`,
          hint: `Ensure that the utype is valid, using the Encryptable type, for example: Encryptable.uint128(100n)`,
          // The value is omitted on purpose: it is the plaintext about to be encrypted.
          context: {
            utype: (item as any).utype,
          },
        });
      }
    }
  }

  if (totalBits > TFHE_RS_ZK_MAX_BITS) {
    throw new CofheError({
      code: CofheErrorCode.ZkPackFailed,
      message: `Total bits ${totalBits} exceeds ${TFHE_RS_ZK_MAX_BITS}`,
      hint: `Ensure that the total bits of the items to encrypt does not exceed ${TFHE_RS_ZK_MAX_BITS}`,
      // The values are omitted on purpose: they are the plaintexts about to be encrypted.
      context: {
        totalBits,
        maxBits: TFHE_RS_ZK_MAX_BITS,
        utypes: items.map((item) => item.utype),
      },
    });
  }

  return builder;
};

// Accepts every push and keeps nothing: lets `zkPack` run for its checks alone.
const checkOnlyBuilder: ZkCiphertextListBuilder = {
  push_boolean: () => {},
  push_u8: () => {},
  push_u16: () => {},
  push_u32: () => {},
  push_u64: () => {},
  push_u128: () => {},
  push_u160: () => {},
  build_with_proof_packed: () => {
    throw new Error('checkOnlyBuilder cannot build a proof');
  },
};

/**
 * Runs the checks `zkPack` makes (at least one item, each value in its type's range, the total
 * bit limit) without packing anything. A worker packs for itself and does not make these checks,
 * so the caller makes them before handing the items over.
 */
export const assertZkPackable = (items: EncryptableItem[]): void => {
  zkPack(items, checkOnlyBuilder);
};

/**
 * Generates ZK proof using main thread (synchronous WASM)
 * This is the fallback when workers are disabled or unavailable
 * @param builder - The ZK ciphertext list builder with packed inputs
 * @param crs - The Compact PKE CRS for proof generation
 * @param metadata - Pre-constructed ZK PoK metadata
 * @returns The serialized proven ciphertext list
 */
export const zkProve = async (
  builder: ZkCiphertextListBuilder,
  crs: ZkCompactPkeCrs,
  metadata: Uint8Array
): Promise<Uint8Array> => {
  return new Promise((resolve) => {
    setTimeout(() => {
      const compactList = builder.build_with_proof_packed(
        crs,
        metadata,
        1 // ZkComputeLoad.Verify
      );

      resolve(compactList.safe_serialize(TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT));
    }, 0);
  });
};

/**
 * Constructs the ZK Proof of Knowledge metadata for the proof:
 * `securityZone (1) || account (20) || chainId (32, big-endian) || consumingContract (20)`.
 *
 * The verifier rebuilds the same bytes from the request fields before it checks the proof, so the
 * proof is bound to the consuming contract itself, not only to the signature the verifier returns.
 * @internal - Used internally within the encrypt module
 */
export const constructZkPoKMetadata = (
  accountAddr: string,
  securityZone: number,
  chainId: number,
  consumingContract: string
): Uint8Array => {
  // Decode the account and contract addresses from hex
  const accountAddrNoPrefix = accountAddr.startsWith('0x') ? accountAddr.slice(2) : accountAddr;
  const accountBytes = hexToBytes(accountAddrNoPrefix);
  const contractNoPrefix = consumingContract.startsWith('0x') ? consumingContract.slice(2) : consumingContract;
  const contractBytes = hexToBytes(contractNoPrefix);

  // Encode chainId as 32 bytes (u256) in big-endian format
  const chainIdBytes = new Uint8Array(32);

  // Since chain IDs are typically small numbers, we can just encode them
  // directly without BigInt operations, filling only the necessary bytes
  // from the right (least significant)
  let value = chainId;
  for (let i = 31; i >= 0 && value > 0; i--) {
    chainIdBytes[i] = value & 0xff;
    value = value >>> 8;
  }

  const metadata = new Uint8Array(1 + accountBytes.length + 32 + contractBytes.length);
  metadata[0] = securityZone;
  metadata.set(accountBytes, 1);
  metadata.set(chainIdBytes, 1 + accountBytes.length);
  metadata.set(contractBytes, 1 + accountBytes.length + 32);

  return metadata;
};

/**
 * The verifier answers 503 for every temporary failure, with no cause and no `Retry-After`. The
 * load balancer in front of it answers its own 502 or 503 while the verifier restarts. So any 5xx
 * except 500 is temporary; 500 is a server fault and a 4xx is a problem with the request. The
 * verifier stores each object only if it is absent, so sending the same proof again is safe.
 */
const ZK_VERIFY_MAX_RETRIES = 3;
const ZK_VERIFY_BASE_DELAY_MS = 1000;
/**
 * No attempt starts after this, but it does not cut an attempt short. A verifier whose storage
 * fails answers after 31 s or more; without this limit, a full storage outage would hold the
 * encrypt for minutes.
 */
const ZK_VERIFY_RETRY_DEADLINE_MS = 30_000;

const isTemporaryVerifyStatus = (status: number): boolean => status > 500 && status < 600;

/** Full jitter: clients that failed together do not all come back at the same moment. */
const verifyRetryDelayMs = (retry: number): number => Math.random() * ZK_VERIFY_BASE_DELAY_MS * 2 ** retry;

/**
 * Whether `value` is a hash as the verifier sends it: a string, decimal or 0x-prefixed, of a
 * 256-bit unsigned integer that is not zero.
 *
 * Checked here, and not left to `parseHandle` where the hash is used: `BigInt('')` is `0n`, so an
 * empty hash would be returned as the zero handle, and any other bad one would be reported as
 * `INVALID_ARGUMENT`, which blames the caller for the verifier's answer. A JSON number is not
 * accepted either: it cannot hold 256 bits, so such a hash would already be rounded.
 */
const isCtHash = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^(0x[0-9a-fA-F]+|[0-9]+)$/.test(value)) return false;
  try {
    return parseHandle(value).value !== 0n;
  } catch {
    return false;
  }
};

/**
 * Narrows the verifier's answer to a batch result. The body is not trusted: a missing field used
 * to surface as a TypeError from the destructuring, and a wrong one as a revert on chain.
 */
const parseVerifyBatchResponse = (text: string): VerifyBatchResultRaw => {
  const malformed = (detail: string) =>
    new CofheError({
      code: CofheErrorCode.ZkVerifyFailed,
      message: `ZK batch proof verification response malformed - ${detail}`,
    });

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // An HTML page from a proxy or a sign-in wall. It is an answer, so it is not retried.
    throw malformed('not JSON');
  }

  const body: Record<string, unknown> = isRecord(json) ? json : {};
  if (body.status !== 'success') throw malformed(String(body.error));

  const data: Record<string, unknown> = isRecord(body.data) ? body.data : {};
  const { ciphertexts, signature, recid } = data;

  if (typeof signature !== 'string' || signature.length === 0) throw malformed('no signature');
  if (recid !== 0 && recid !== 1) throw malformed('recid is not 0 or 1');
  if (!Array.isArray(ciphertexts)) throw malformed('no ciphertexts');

  const answered: unknown[] = ciphertexts;
  const outputs = answered.map((ciphertext): VerifyBatchOutputRaw => {
    const fields: Record<string, unknown> = isRecord(ciphertext) ? ciphertext : {};
    const { ct_hash, ct_type } = fields;
    if (ct_hash === undefined || typeof ct_type !== 'number' || !Number.isInteger(ct_type)) {
      throw malformed('a ciphertext has no ct_hash or ct_type');
    }
    if (!isCtHash(ct_hash)) throw malformed('a ct_hash is not a non-zero 256-bit integer in a string');
    return { ct_hash, ct_type };
  });

  return { ciphertexts: outputs, signature, recid };
};

/**
 * Checks that the verifier answered for the inputs that were sent: one output per input, each of
 * the type its input was encrypted as. `execute()` returns the outputs by position, so an answer
 * that is short, long or reordered would hand the caller a hash of one type typed as another, and
 * the mistake would only show as a revert when the transaction is sent.
 *
 * @throws {CofheError} `ZK_VERIFY_FAILED`
 */
export const assertOutputsMatchInputs = (outputs: VerifyBatchOutputRaw[], items: EncryptableItem[]): void => {
  const mismatch = (message: string, context: Record<string, unknown>) =>
    new CofheError({
      code: CofheErrorCode.ZkVerifyFailed,
      message,
      hint: 'The verifier did not answer for the inputs that were sent. Retry; if it happens again, report it with the context of this error.',
      context,
    });

  if (outputs.length !== items.length) {
    throw mismatch(`Verifier returned ${outputs.length} ciphertexts for ${items.length} inputs`, {
      outputs: outputs.length,
      inputs: items.length,
    });
  }

  outputs.forEach((output, index) => {
    const expected = items[index]?.utype;
    if (output.ct_type !== expected) {
      throw mismatch(`Verifier returned type ${output.ct_type} for input ${index}, encrypted as type ${expected}`, {
        index,
        returnedType: output.ct_type,
        expectedType: expected,
      });
    }
  });
};

/**
 * One answer of the verifier, its body read as text while the request's signal still covers it.
 * The text is parsed after the retry loop: a body that fails to arrive is retried, one that
 * arrived and is not JSON is not.
 */
type VerifyAttempt = { status: number; ok: boolean; body: string };

export const zkVerifyBatch = async (
  verifierUrl: string,
  serializedBytes: Uint8Array,
  address: string,
  securityZone: number,
  chainId: number,
  consumingContract: string,
  signal?: AbortSignal
): Promise<VerifyBatchResult> => {
  // Built once, and the only copy of the hex proof kept across retries: every attempt sends it.
  const body = JSON.stringify({
    packed_list: toHexString(serializedBytes),
    account_addr: address,
    security_zone: new Uint8Array([securityZone])[0],
    chain_id: chainId,
    contract_address: consumingContract,
  });

  // The status of the last attempt, while its body has not arrived. It is on the final error only
  // if that body never arrives.
  let lostBodyStatus: number | undefined;

  try {
    const startedAt = Date.now();
    let attempt: VerifyAttempt | undefined;
    let networkError: unknown;
    for (let retry = 0; ; retry++) {
      lostBodyStatus = undefined;
      attempt = await cofheRequest(
        `${verifierUrl}/verifyBatch`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
        { op: 'verifyBatch', signal },
        async (response): Promise<VerifyAttempt> => {
          lostBodyStatus = response.status;
          const text = await response.text();
          lostBodyStatus = undefined;
          return { status: response.status, ok: response.ok, body: text };
        }
      ).catch((e: unknown) => {
        // An abort is the caller's decision, not a failure to retry.
        if (isCofheError(e, CofheErrorCode.RequestAborted)) throw e;
        // No whole answer arrived: usually a network error. A bad URL or a CORS block also lands
        // here, and fails the same way once the retries run out.
        //
        // Decision: an answer whose body breaks off is retried whatever its status, also a 400 or
        // a 500, which are final when they arrive whole.
        // - The body is what says why the verifier refused. Failing on the status alone would
        //   drop the one attempt that could still fetch the reason.
        // - A connection cut after the headers is a fault of the network or of a proxy, not of
        //   the request, and the status may not be the verifier's own.
        // - Sending the proof again is safe (see above), and a real 400 arrives whole on the
        //   next attempt and ends the loop there.
        networkError = e;
        return undefined;
      });
      if (attempt && !isTemporaryVerifyStatus(attempt.status)) break;

      const delay = verifyRetryDelayMs(retry);
      if (retry >= ZK_VERIFY_MAX_RETRIES || Date.now() - startedAt + delay >= ZK_VERIFY_RETRY_DEADLINE_MS) break;
      await sleepOrAbort(delay, signal, 'verifyBatch');
    }
    if (!attempt) throw networkError;

    if (!attempt.ok) {
      throw new CofheError({
        code: CofheErrorCode.ZkVerifyFailed,
        message: `HTTP error! ZK batch proof verification failed - ${attempt.body}`,
        httpStatus: attempt.status,
      });
    }

    const { ciphertexts, signature, recid } = parseVerifyBatchResponse(attempt.body);

    return {
      outputs: ciphertexts,
      signature: concatSigRecid(signature, recid),
    };
  } catch (e) {
    if (isCofheError(e, CofheErrorCode.RequestAborted)) throw e;
    throw new CofheError({
      code: CofheErrorCode.ZkVerifyFailed,
      message: `ZK batch proof verification failed`,
      cause: e instanceof Error ? e : undefined,
      // Kept from the HTTP error above, or from a last answer whose body did not arrive, so the
      // status is on the error the caller sees.
      httpStatus: isCofheError(e) ? e.httpStatus : lostBodyStatus,
    });
  }
};

export const concatSigRecid = (signature: string, recid: number): `0x${string}` => {
  return `${signature}${(recid + 27).toString(16).padStart(2, '0')}` as `0x${string}`;
};

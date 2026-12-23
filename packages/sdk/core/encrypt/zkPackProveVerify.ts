import { TFHE_RS_ZK_MAX_BITS, TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT } from '../consts';
import { CofheError, CofheErrorCode, isCofheError } from '../error';
import { type EncryptableItem, FheTypes } from '../types';
import { toBigIntOrThrow, validateBigIntInRange, toHexString, hexToBytes, sleep } from '../utils';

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
          message: `Invalid utype: ${(item as any).utype}`,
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

export const zkVerifyBatch = async (
  verifierUrl: string,
  serializedBytes: Uint8Array,
  address: string,
  securityZone: number,
  chainId: number,
  consumingContract: string
): Promise<VerifyBatchResult> => {
  const sz_byte = new Uint8Array([securityZone]);

  // Built once, and the only copy of the hex proof kept across retries: every attempt sends it.
  const body = JSON.stringify({
    packed_list: toHexString(serializedBytes),
    account_addr: address,
    security_zone: sz_byte[0],
    chain_id: chainId,
    contract_address: consumingContract,
  });

  // Send request to verification server
  try {
    const startedAt = Date.now();
    let response: Response | undefined;
    let networkError: unknown;
    for (let retry = 0; ; retry++) {
      response = await fetch(`${verifierUrl}/verifyBatch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body,
      }).catch((e: unknown) => {
        // No answer arrived: usually a network error. A bad URL or a CORS block also lands here,
        // and fails the same way once the retries run out.
        networkError = e;
        return undefined;
      });
      if (response && !isTemporaryVerifyStatus(response.status)) break;

      const delay = verifyRetryDelayMs(retry);
      if (retry >= ZK_VERIFY_MAX_RETRIES || Date.now() - startedAt + delay >= ZK_VERIFY_RETRY_DEADLINE_MS) break;
      // Nothing reads the body of an answer we retry; cancel it during the wait so it frees its
      // connection. A body that already failed (a reset mid-body) rejects the cancel, which is ignored.
      void response?.body?.cancel().catch(() => undefined);
      await sleep(delay);
    }
    if (!response) throw networkError;

    if (!response.ok) {
      // Get the response body as text for better error details
      const errorBody = await response.text();
      throw new CofheError({
        code: CofheErrorCode.ZkVerifyFailed,
        message: `HTTP error! ZK batch proof verification failed - ${errorBody}`,
        httpStatus: response.status,
      });
    }

    const json = (await response.json()) as { status: string; data: VerifyBatchResultRaw; error: string };

    if (json.status !== 'success') {
      throw new CofheError({
        code: CofheErrorCode.ZkVerifyFailed,
        message: `ZK batch proof verification response malformed - ${json.error}`,
      });
    }

    const { ciphertexts, signature, recid } = json.data;

    return {
      outputs: ciphertexts,
      signature: concatSigRecid(signature, recid),
    };
  } catch (e) {
    throw new CofheError({
      code: CofheErrorCode.ZkVerifyFailed,
      message: `ZK batch proof verification failed`,
      cause: e instanceof Error ? e : undefined,
      // Kept from the HTTP error above, so the status is on the error the caller sees.
      httpStatus: isCofheError(e) ? e.httpStatus : undefined,
    });
  }
};

export const concatSigRecid = (signature: string, recid: number): `0x${string}` => {
  return `${signature}${(recid + 27).toString(16).padStart(2, '0')}` as `0x${string}`;
};

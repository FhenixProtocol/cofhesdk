/* eslint-disable no-dupe-class-members */
import { hardhat } from '@/chains';
import { type ACP } from '@/acps';

import { getThresholdNetworkUrlOrThrow } from '../config';
import { CofheError, CofheErrorCode } from '../error';
import { BaseBuilder, type BaseBuilderParams } from '../baseBuilder';
import { cofheMocksDecryptForTx } from './cofheMocksDecryptForTx';
import { sleep } from '../utils';
import { type DecryptPollCallbackFunction } from '../types';
import { tnDecryptV2 } from './tnDecryptV2';

const DEFAULT_ACCESS_DENIED_RETRY_TIMEOUT_MS = 0;

/**
 * API
 *
 * await client.decryptForTx(ctHash)
 *   .setChainId(chainId)
 *   .execute()
 *
 * If chainId not set, uses client's chainId.
 *
 * The request never carries an ACP. The result is meant to be published on-chain, where anyone can
 * read it, so the network only answers for a handle that is publicly decryptable
 * (`FHE.allowPublic` / `FHE.allowGlobal`). A private value is read with `decryptForView`.
 *
 * Returns the decrypted value + proof ready for tx.
 */

type DecryptForTxBuilderParams = BaseBuilderParams & {
  ctHash: bigint | string;
};

export type DecryptForTxResult = {
  ctHash: bigint | string;
  decryptedValue: bigint;
  signature: `0x${string}`; // Threshold network signature for publishDecryptResult
};

/**
 * @deprecated Use `DecryptForTxBuilder`. There is no ACP mode to choose any more, so the builder
 * has one shape.
 */
export type DecryptForTxBuilderUnset = DecryptForTxBuilder;

/**
 * @deprecated Use `DecryptForTxBuilder`. There is no ACP mode to choose any more, so the builder
 * has one shape.
 */
export type DecryptForTxBuilderSelected = DecryptForTxBuilder;

export class DecryptForTxBuilder extends BaseBuilder {
  private ctHash: bigint | string;
  private pollCallback?: DecryptPollCallbackFunction;
  private accessDeniedRetryTimeoutMs = DEFAULT_ACCESS_DENIED_RETRY_TIMEOUT_MS;

  constructor(params: DecryptForTxBuilderParams) {
    super({
      config: params.config,
      chainId: params.chainId,
      account: params.account,
      _mocksRequestFn: params._mocksRequestFn,
    });

    this.ctHash = params.ctHash;
  }

  /**
   * @param chainId - Chain to decrypt values from. Used to fetch the threshold network URL.
   *
   * Overrides the chainId this builder was created with.
   *
   * Example:
   * ```typescript
   * const result = await decryptForTx(ctHash)
   *   .setChainId(11155111)
   *   .execute();
   * ```
   *
   * @returns The chainable DecryptForTxBuilder instance.
   */
  setChainId(chainId: number): DecryptForTxBuilder {
    this.chainId = chainId;
    return this;
  }

  getChainId(): number | undefined {
    return this.chainId;
  }

  /**
   * @param account - Kept for symmetry with `decryptForView`. `decryptForTx` does not use it: the
   * request carries no ACP, so it does not depend on an account.
   *
   * Overrides the account this builder was created with.
   *
   * Example:
   * ```typescript
   * const result = await decryptForTx(ctHash)
   *   .setAccount('0x1234567890123456789012345678901234567890')
   *   .execute();
   * ```
   *
   * @returns The chainable DecryptForTxBuilder instance.
   */
  setAccount(account: string): DecryptForTxBuilder {
    this.account = account;
    return this;
  }

  getAccount(): string | undefined {
    return this.account;
  }

  /**
   * Registers a callback that runs before each retry of the request: while the network answers
   * that the result is not ready yet (204), or that access is denied inside the window set by
   * `setAccessDeniedRetryTimeout`.
   */
  onPoll(callback: DecryptPollCallbackFunction): DecryptForTxBuilder {
    this.pollCallback = callback;
    return this;
  }

  /**
   * @deprecated Has no effect. A 404 from the network is never retried: it means the network has
   * no ciphertext for the handle, which waiting does not fix. Will be removed in a future major
   * release.
   */
  set404RetryTimeout(_timeoutMs: number): DecryptForTxBuilder {
    return this;
  }

  /**
   * Keep asking for up to `timeoutMs` while the network answers that access to the handle is
   * denied (the handle is not publicly decryptable). Off by default
   * (0): that answer is normally final.
   *
   * Use it when you decrypt a handle right after the transaction that grants access to it. The
   * network reads grants from the chain and can be a block behind your own RPC; until it has
   * seen the transaction it answers "denied" for a handle you are about to be allowed to read.
   */
  setAccessDeniedRetryTimeout(timeoutMs: number): DecryptForTxBuilder {
    if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
      throw new CofheError({
        code: CofheErrorCode.InvalidArgument,
        message:
          'decryptForTx: setAccessDeniedRetryTimeout(timeoutMs) expects a finite number greater than or equal to 0.',
        context: {
          timeoutMs,
        },
      });
    }

    this.accessDeniedRetryTimeoutMs = timeoutMs;
    return this;
  }

  /**
   * @deprecated Has no effect. `decryptForTx` no longer sends an ACP: a result that is going to be
   * published on-chain can only be requested for a handle that is publicly decryptable
   * (`FHE.allowPublic` / `FHE.allowGlobal`). To read a private value, use `decryptForView`.
   * Will be removed in a future major release.
   */
  withACP(): DecryptForTxBuilder;
  /** @deprecated Has no effect, see `withACP()`. */
  withACP(acpHash: string): DecryptForTxBuilder;
  /** @deprecated Has no effect, see `withACP()`. */
  withACP(acp: ACP): DecryptForTxBuilder;
  withACP(_acpOrACPHash?: ACP | string): DecryptForTxBuilder {
    return this;
  }

  /**
   * @deprecated Not needed any more: `decryptForTx` never sends an ACP, so call `.execute()`
   * directly. Will be removed in a future major release.
   */
  withoutACP(): DecryptForTxBuilder {
    return this;
  }

  /** @deprecated Always `undefined`: `decryptForTx` no longer takes an ACP. */
  getACP(): ACP | undefined {
    return undefined;
  }

  /** @deprecated Always `undefined`: `decryptForTx` no longer takes an ACP. */
  getACPHash(): string | undefined {
    return undefined;
  }

  private async getThresholdNetworkUrl(): Promise<string> {
    this.assertChainId();
    return getThresholdNetworkUrlOrThrow(this.config, this.chainId);
  }

  /**
   * On hardhat, interact with MockThresholdNetwork contract
   */
  private async mocksDecryptForTx(): Promise<DecryptForTxResult> {
    this.assertMocksRequestFn();

    // Configurable delay before decrypting to simulate the CoFHE decrypt processing time
    // Recommended 1000ms on web
    // Recommended 0ms on hardhat (will be called during tests no need for fake delay)
    const delay = this.config.mocks.decryptDelay;
    if (delay > 0) await sleep(delay);

    return await cofheMocksDecryptForTx(this.ctHash, this._mocksRequestFn);
  }

  /**
   * In the production context, perform a true decryption with the CoFHE coprocessor.
   */
  private async productionDecryptForTx(): Promise<DecryptForTxResult> {
    this.assertChainId();

    const thresholdNetworkUrl = await this.getThresholdNetworkUrl();

    const { decryptedValue, signature } = await tnDecryptV2({
      ctHash: this.ctHash,
      chainId: this.chainId,
      thresholdNetworkUrl,
      accessDeniedRetryTimeoutMs: this.accessDeniedRetryTimeoutMs,
      onPoll: this.pollCallback,
    });

    return {
      ctHash: this.ctHash,
      decryptedValue,
      signature,
    };
  }

  /**
   * Final step of the decryptForTx process. MUST BE CALLED LAST IN THE CHAIN.
   *
   * Fails with `NOT_PUBLICLY_ALLOWED` when the handle is not publicly decryptable.
   */
  async execute(): Promise<DecryptForTxResult> {
    this.assertChainId();

    if (this.chainId === hardhat.id) {
      return await this.mocksDecryptForTx();
    } else {
      return await this.productionDecryptForTx();
    }
  }
}

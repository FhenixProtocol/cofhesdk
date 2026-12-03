import { useEffect } from 'react';
import { useCofheContext, useInternalQuery, useInternalQueryClient } from '@/providers';
import { removeDecryptsOfACPs } from '@/providers/acpDecryptCache';
import { isHandleOutOfScope, useCofheEffectiveACP, type CofheACPInput } from './useCofheACPScope';
import { useCofheChainId } from './useCofheConnection';
import { isCofheError, FheTypes, type DecryptPollCallbackFunction, type UnsealedItem } from '@cofhe/sdk';
import type { UseQueryOptions, UseQueryResult } from '@tanstack/react-query';
import { assert } from 'ts-essentials';
import type { EncryptedReturnTypeByUtype } from '@cofhe/abi';
import type { CofheDecryptMeta } from '@/meta';

/**
 * The cache key of one decrypt: a ciphertext handle decrypted on one chain, shaped like the read
 * key — `[prefix, chainId, ctHash, utype, acpHash]`. The chain is part of the key because it selects
 * the ACP and threshold network that answer — the same handle on two chains is two requests.
 * `acpHash` names the ACP that decrypts (a hook's `acp` option, a `<CofheACPScope>`, or the active
 * ACP), so a value decrypted with one ACP never answers for another: the same handle may be
 * decryptable with a shared ACP and not with the user's own, also when the active ACP changes.
 */
export function constructCofheDecryptQueryKey(params: {
  ctHash: string | undefined;
  utype: FheTypes | undefined;
  chainId: number | undefined;
  acpHash?: string;
}): readonly unknown[] {
  return ['decryptCiphertext', params.chainId, params.ctHash, params.utype, params.acpHash];
}

/**
 * What `useCofheDecrypt` returns: the query result of the decrypt, and the two cases in which no
 * decrypt is sent and no value will arrive.
 */
export type UseCofheDecryptReturnType<TData> = UseQueryResult<TData, Error> & {
  /**
   * The handle is 0: the contract never wrote this value, so there is no ciphertext. Nothing is sent
   * for decryption and `data` stays undefined. The contract library computes with such a handle as
   * the zero of its type (0, `false`), so a balance can be shown as 0; whether "never written" means
   * zero for other values is for the app to decide.
   */
  isUninitialized: boolean;
  /**
   * The decrypt ACP is a SNAPSHOT (handle-scope) share that does not list this handle, so it is never
   * sent for decryption. Shares of other scopes are not pre-checked: a value they do not cover
   * shows as a decrypt error.
   */
  isOutOfScope: boolean;
};

/** @deprecated Use `UseCofheDecryptReturnType`. */
export type UseCofheDecryptResult<TData> = UseCofheDecryptReturnType<TData>;

/** What `useCofheDecrypt` takes: the ciphertext, and where and with which ACP to decrypt it. */
export type UseCofheDecryptParameters<U extends FheTypes = FheTypes> = {
  input?: EncryptedReturnTypeByUtype<U>;
  onPoll?: DecryptPollCallbackFunction;
  /** Consumer-supplied metadata for debug/activity views. */
  meta?: CofheDecryptMeta;
  /** Structural context from the originating read (address/method), for recognition. */
  context?: { chainId?: number; address?: string; functionName?: string };
  /**
   * The chain the ciphertext lives on — the connected chain by default. Gates on and decrypts
   * with THAT chain's active ACP, e.g. for a value read through a chain-pinned read.
   */
  chainId?: number;
  /**
   * Decrypt with this ACP (or the hash of a stored one) instead of the enclosing
   * `<CofheACPScope>` or the active ACP. The active ACP is not changed.
   */
  acp?: CofheACPInput;
};

/** The React Query options of `useCofheDecrypt`, its second argument. */
export type UseCofheDecryptQueryOptions<U extends FheTypes = FheTypes, TSelectedData = UnsealedItem<U>> = Omit<
  UseQueryOptions<UnsealedItem<U>, Error, TSelectedData>,
  'queryKey' | 'queryFn'
>;

/**
 * Hook to decrypt a ciphertext using the Cofhe client.
 * @param input - Ciphertext and FHE type
 * @param onPoll - Optional callback fired before each retry of the decrypt request
 * @param chainId - Chain the ciphertext lives on (default: the connected chain)
 * @param acp - ACP to decrypt with (default: the enclosing `<CofheACPScope>`, else the active ACP)
 * @param queryOptions - Optional React Query options
 * @returns The decrypt query result (`data` is the decrypted value), with `isUninitialized` and
 *   `isOutOfScope` for the two cases in which nothing is sent
 */
export function useCofheDecrypt<U extends FheTypes, TSeletedData = UnsealedItem<U>>(
  { input, onPoll, meta, context, chainId, acp }: UseCofheDecryptParameters<U>,
  queryOptions?: UseCofheDecryptQueryOptions<U, TSeletedData>
): UseCofheDecryptReturnType<TSeletedData> {
  const { client } = useCofheContext();
  // The chain this decrypt runs on: the one given, else the connected chain. It picks the ACP
  // below and the threshold network inside the builder, so it is part of the cache key.
  const connectedChainId = useCofheChainId();
  const decryptChainId = chainId ?? connectedChainId;
  // Sealed-output decryption runs against one ACP — the `acp` option, else the enclosing scope's,
  // else the ACTIVE one. Without a currently VALID one the request is guaranteed to fail
  // server-side ("ACP is expired"/missing), so don't fire it at all. Note the ciphertext input may
  // still be present from a cached read taken while the ACP was valid, so this gate cannot be left
  // to the read hook.
  const effectiveACP = useCofheEffectiveACP({ acp, chainId });
  const scopedACP = effectiveACP.scoped ? effectiveACP.acp : undefined;

  const decryptACP = effectiveACP.acp;

  // An ACP that is no longer valid (e.g. expired) takes its plaintext with it: the disabled query
  // would otherwise keep serving the value decrypted while it was valid. The user own active ACP
  // keeps its values (they are the user own data, and persisted).
  const queryClient = useInternalQueryClient();
  const invalidHash =
    decryptACP && !effectiveACP.isValid && (effectiveACP.scoped || decryptACP.type !== 'self')
      ? decryptACP.hash
      : undefined;
  useEffect(() => {
    if (invalidHash) removeDecryptsOfACPs(queryClient, new Set([invalidHash]));
  }, [invalidHash, queryClient]);

  const {
    enabled: userEnabled,
    meta: optionMeta,
    retry = (failureCount: number, error: Error) => {
      if (isCofheError(error)) return false; // don't retry decryption errors

      // default retry behavior - 3 retries
      return failureCount < 3;
    },
    ...restQueryOptions
  } = queryOptions || {};
  // A SNAPSHOT share that does not list this handle can only fail: never send it.
  const isOutOfScope = isHandleOutOfScope(scopedACP, input?.ctHash);
  // A 0 handle has no ciphertext behind it: never send it either.
  const isUninitialized = !!input && BigInt(input.ctHash) === 0n;
  const enabled =
    !!input && !isUninitialized && !!client && effectiveACP.isValid && !isOutOfScope && (userEnabled ?? true);

  const result = useInternalQuery({
    enabled,
    queryKey: constructCofheDecryptQueryKey({
      ctHash: input?.ctHash.toString(),
      utype: input?.utype,
      chainId: decryptChainId,
      acpHash: decryptACP?.hash,
    }),
    queryFn: async () => {
      assert(input, 'input is guaranteed to be defined by enabled condition');
      const builder = client.decryptForView(input.ctHash, input.utype);
      if (chainId !== undefined) builder.setChainId(chainId);
      if (scopedACP) builder.withACP(scopedACP);
      if (onPoll) builder.onPoll(onPoll);
      return builder.execute();
    },
    meta: {
      // Persist only what the user own ACP decrypts, whether chosen or active: plaintext decrypted
      // with a shared ACP must not outlive the share, so it stays in memory.
      persist: decryptACP?.type === 'self',
      kind: 'cofheDecrypt',
      ctHash: input?.ctHash?.toString(),
      chainId: context?.chainId ?? decryptChainId,
      address: context?.address,
      functionName: context?.functionName,
      consumer: meta,
      ...optionMeta,
    },
    ...restQueryOptions,
    retry,
  });

  return { ...result, isUninitialized, isOutOfScope };
}

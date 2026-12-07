import { useCallback } from 'react';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import type { Hex } from 'viem';
import type { ACP, ImportSharedACPOptions, IncomingShare, RecipientACP, ShareLabel } from '@cofhe/sdk/acps';
import { CofheError, isCofheError, CofheErrorCode } from '@cofhe/sdk';
import { useInternalMutation, useInternalQuery, useInternalQueryClient } from '../../providers/index.js';
import { useCofheClient } from '../useCofheClient.js';
import { useCofheACPs } from '../useCofheACPs.js';
import { ACP_STATUS_QUERY_KEY } from '../useCofheACPScope.js';
import { useCofheAccount, useCofheChainId } from '../useCofheConnection.js';

const INCOMING_SHARES_KEY = 'cofhe-incoming-shares';
const INCOMING_SHARES_REFETCH_MS = 15_000;

/** What a share is posted with: its labels, or an already encoded metadata blob. */
type ShareOnChainOptions = { labels?: readonly ShareLabel[]; metadata?: Hex };

type MutationCallbacks = {
  onSuccess?: () => void;
  onError?: (error: Error) => void;
};

/**
 * Wait until the write is mined, so the next read (registry, revoker) sees it. A reverted tx
 * rejects, so callers don't report a share, removal or revocation that never happened.
 */
async function mined(client: ReturnType<typeof useCofheClient>, hash: Hex): Promise<Hex> {
  const { publicClient } = client.getSnapshot();
  const receipt = await publicClient?.waitForTransactionReceipt({ hash });
  if (receipt && receipt.status !== 'success') {
    throw new Error(`Transaction ${hash} reverted`);
  }
  return hash;
}

export type UseCofheIncomingSharesParameters = { enabled?: boolean; refetchIntervalMs?: number };
export type UseCofheIncomingSharesReturnType = UseQueryResult<IncomingShare[], Error>;

export type UseCofheShareOnChainParameters = MutationCallbacks;
/** The signed sharing ACP to post, alone or with the labels (or encoded metadata) of its handles. */
export type UseCofheShareOnChainVariables = ACP | ({ acp: ACP } & ShareOnChainOptions);
export type UseCofheShareOnChainReturnType = UseMutationResult<
  { txHash: Hex; shareId: Hex },
  Error,
  UseCofheShareOnChainVariables
>;

export type UseCofheImportSharedParameters = MutationCallbacks & { activate?: boolean };
/** The share to import: its exported JSON, import options, or a share read from the registry. */
export type UseCofheImportSharedVariables = string | ImportSharedACPOptions | IncomingShare;
export type UseCofheImportSharedReturnType = UseMutationResult<RecipientACP, Error, UseCofheImportSharedVariables>;

export type UseCofheRemoveShareParameters = MutationCallbacks;
/** `mutate` takes the share id; `data` is the hash of the mined transaction. */
export type UseCofheRemoveShareReturnType = UseMutationResult<Hex, Error, Hex>;

export type UseCofheRevokeACPParameters = MutationCallbacks;
/** `mutate` takes the ACP to revoke; `data` is the hash of the mined transaction. */
export type UseCofheRevokeACPReturnType = UseMutationResult<Hex, Error, ACP>;

/**
 * Importable on-chain shares addressed to the connected account: unexpired, not revoked, and not
 * yet imported by this account (matched by issuer signature). Polls the share registry, resolved
 * from the chain ACL with `acp.sharingRegistry` config as an override; an empty list on chains
 * without a registry.
 */
export const useCofheIncomingShares = ({
  enabled = true,
  refetchIntervalMs = INCOMING_SHARES_REFETCH_MS,
}: UseCofheIncomingSharesParameters = {}): UseCofheIncomingSharesReturnType => {
  const cofheClient = useCofheClient();
  const account = useCofheAccount();
  const chainId = useCofheChainId();
  const received = useCofheACPs({ type: 'recipient' });

  // Leave out shares this account already imported. Filtering in `select` (rather than copying the
  // result) keeps react-query's tracked properties: consumers re-render only on what they read.
  const select = useCallback(
    (shares: IncomingShare[]) =>
      shares.filter(
        (share) => !received.some((acp) => acp.issuerSignature.toLowerCase() === share.issuerSignature.toLowerCase())
      ),
    [received]
  );

  return useInternalQuery<IncomingShare[]>({
    queryKey: [INCOMING_SHARES_KEY, chainId, account],
    enabled: enabled && account != null && chainId != null,
    refetchInterval: refetchIntervalMs,
    queryFn: async () => {
      try {
        return await cofheClient.acp.getIncomingShares();
      } catch (e) {
        // no registry on this chain: sharing is simply unavailable, not an error
        if (isCofheError(e, CofheErrorCode.MissingConfig)) return [];
        throw e;
      }
    },
    select,
  });
};

/**
 * Issuer side: post a signed sharing ACP to the on-chain share registry, optionally with the labels
 * of its handles (`{ acp, labels }`, one label per handle). Resolves once mined.
 */
export const useCofheShareOnChain = ({
  onSuccess,
  onError,
}: UseCofheShareOnChainParameters = {}): UseCofheShareOnChainReturnType => {
  const cofheClient = useCofheClient();

  return useInternalMutation<{ txHash: Hex; shareId: Hex }, Error, UseCofheShareOnChainVariables>({
    onSuccess,
    onError,
    mutationFn: async (input) => {
      const { acp, ...options } = 'acp' in input ? input : { acp: input };
      const result = await cofheClient.acp.shareOnChain(acp, options);
      await mined(cofheClient, result.txHash);
      return result;
    },
  });
};

/**
 * Recipient side: import a share, from its exported JSON or from the on-chain registry
 * (an `IncomingShare`). Signs and stores it; `activate` (default `true`) also makes it the
 * active ACP. Pass `false` to keep the user own ACP active and use the imported one in a
 * `<CofheACPScope>`.
 */
export const useCofheImportShared = ({
  activate = true,
  onSuccess,
  onError,
}: UseCofheImportSharedParameters = {}): UseCofheImportSharedReturnType => {
  const cofheClient = useCofheClient();
  const queryClient = useInternalQueryClient();

  return useInternalMutation<RecipientACP, Error, UseCofheImportSharedVariables>({
    onSuccess,
    onError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: [INCOMING_SHARES_KEY] }),
    mutationFn: async (input) =>
      typeof input !== 'string' && 'shareId' in input
        ? cofheClient.acp.importFromChain(input, { activate })
        : cofheClient.acp.importShared(input, { activate }),
  });
};

/**
 * Remove a share from the registry: the recipient dismisses it (after importing, or to decline),
 * the issuer retracts a pending one. Resolves once mined.
 */
export const useCofheRemoveShare = ({
  onSuccess,
  onError,
}: UseCofheRemoveShareParameters = {}): UseCofheRemoveShareReturnType => {
  const cofheClient = useCofheClient();
  const queryClient = useInternalQueryClient();

  return useInternalMutation<Hex, Error, Hex>({
    onSuccess,
    onError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: [INCOMING_SHARES_KEY] }),
    mutationFn: async (shareId) => mined(cofheClient, await cofheClient.acp.dismissShare(shareId)),
  });
};

/**
 * Issuer side: revoke an ACP through its revoker contract. Resolves once mined, then the ACP
 * on-chain status (`useCofheACPStatus`, `<CofheACPScope>`) re-reads as revoked.
 */
export const useCofheRevokeACP = ({
  onSuccess,
  onError,
}: UseCofheRevokeACPParameters = {}): UseCofheRevokeACPReturnType => {
  const cofheClient = useCofheClient();
  const queryClient = useInternalQueryClient();

  return useInternalMutation<Hex, Error, ACP>({
    onSuccess,
    onError,
    onSettled: (_data, _error, acp) => queryClient.invalidateQueries({ queryKey: [ACP_STATUS_QUERY_KEY, acp.hash] }),
    mutationFn: async (acp) => mined(cofheClient, await cofheClient.acp.revokeACP(acp)),
  });
};

// Names used inside this package before the hooks were exported.
/** @deprecated Use `useCofheIncomingShares`. */
export const useIncomingShares = () => useCofheIncomingShares();
/** @deprecated Use `useCofheShareOnChain`. */
export const useShareOnChain = useCofheShareOnChain;
/** @deprecated Use `useCofheImportShared` (which also takes `activate`). */
export const useImportFromChain = (callbacks: MutationCallbacks = {}) => useCofheImportShared(callbacks);
/** @deprecated Use `useCofheRemoveShare`. */
export const useRemoveShare = useCofheRemoveShare;

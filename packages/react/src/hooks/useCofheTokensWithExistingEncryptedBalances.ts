import { useMemo } from 'react';
import type { Address } from 'viem';

import type { ConfidentialToken } from '@/types/token';
import { useCofheAccount, useCofheChainId } from './useCofheConnection';
import { useCofheTokens } from './useCofheTokenLists';
import { getTokenTypeContracts } from '../constants/tokenTypeConfig';
import {
  useCofheReadContracts,
  type CofheReadContractsContract,
  type UseCofheReadContractsQueryOptions,
} from './useCofheReadContracts';

function asCtHash(value: unknown): bigint | undefined {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'string') {
    try {
      return BigInt(value);
    } catch {
      return undefined;
    }
  }
  if (value && typeof value === 'object' && 'ctHash' in value) {
    const ctHash = (value as { ctHash?: unknown }).ctHash;
    if (typeof ctHash === 'bigint') return ctHash;
    if (typeof ctHash === 'string') {
      try {
        return BigInt(ctHash);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export type UseCofheTokensWithExistingBalancesInput = {
  /** Defaults to the connected chain. The balance reads stay disabled while an explicit id differs from it. */
  chainId?: number;
  accountAddress?: Address;
};

export type UseCofheTokensWithExistingBalancesResult = {
  tokens: ConfidentialToken[];
  tokensWithExistingEncryptedBalance: ConfidentialToken[];
  ctHashByTokenAddress: Record<string, bigint>;

  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: Error | null;

  refetch: () => Promise<unknown>;
};

/**
 * Returns tokens whose confidential (encrypted) balance handle exists for the given account.
 *
 * This does NOT decrypt balances. It only checks if the encrypted balance return value (ctHash) is non-zero.
 */
export function useCofheTokensWithExistingEncryptedBalances(
  { chainId: _chainId, accountAddress }: UseCofheTokensWithExistingBalancesInput = {},
  queryOptions?: UseCofheReadContractsQueryOptions
): UseCofheTokensWithExistingBalancesResult {
  const connectedAccount = useCofheAccount();
  const account = accountAddress ?? connectedAccount;
  const currentChainId = useCofheChainId();
  const chainIdForTokens = _chainId ?? currentChainId;

  const tokens = useCofheTokens(chainIdForTokens);

  const contracts = useMemo((): readonly CofheReadContractsContract[] => {
    if (!account) return [];

    return tokens.map((token) => {
      const config = getTokenTypeContracts(token.extensions.fhenix.confidentialityType).confidentialBalance;
      return {
        address: token.address,
        abi: config.abi,
        functionName: config.functionName,
        args: [account],
      };
    });
  }, [account, tokens]);

  const read = useCofheReadContracts(
    {
      chainId: _chainId,
      contracts,
      multicallOptions: {
        allowFailure: true,
      },
    },
    {
      refetchOnMount: false,
      ...queryOptions,
      enabled: (queryOptions?.enabled ?? true) && !!account && tokens.length > 0,
    }
  );

  const { tokensWithExistingEncryptedBalance, ctHashByTokenAddress, error } = useMemo(() => {
    const map: Record<string, bigint> = {};
    const filtered: ConfidentialToken[] = [];

    const items = read.data;
    if (!items || items.length === 0) {
      return {
        tokensWithExistingEncryptedBalance: filtered,
        ctHashByTokenAddress: map,
        error: read.error ?? null,
      };
    }

    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      const item = items[index];
      if (!token || !item) continue;
      if (item.status === 'failure') continue;

      const ctHash = asCtHash(item.result);
      if (ctHash == null) continue;
      if (ctHash === 0n) continue;

      map[token.address.toLowerCase()] = ctHash;
      filtered.push(token);
    }

    return {
      tokensWithExistingEncryptedBalance: filtered,
      ctHashByTokenAddress: map,
      error: read.error ?? null,
    };
  }, [read.data, read.error, tokens]);

  return {
    tokens,
    tokensWithExistingEncryptedBalance,
    ctHashByTokenAddress,

    isLoading: read.isLoading,
    isFetching: read.isFetching,
    isError: read.isError,
    error,

    refetch: read.refetch,
  };
}

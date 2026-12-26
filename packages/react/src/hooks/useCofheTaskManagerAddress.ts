import type { UseQueryResult } from '@tanstack/react-query';
import type { Address } from 'viem';
import { getTaskManagerAddress } from '@cofhe/sdk';
import { useInternalQuery } from '@/providers';
import { useCofheChainId, useCofhePublicClient } from './useCofheConnection';

export type UseCofheTaskManagerAddressReturnType = UseQueryResult<Address, Error>;

/**
 * Resolves the connected chain's Task Manager through the CoFHEAddressBook.
 * The SDK caches the resolution per chain, so this is one RPC call per chain per session.
 */
export function useCofheTaskManagerAddress(): UseCofheTaskManagerAddressReturnType {
  const publicClient = useCofhePublicClient();
  const chainId = useCofheChainId();

  return useInternalQuery({
    queryKey: ['cofheTaskManagerAddress', chainId] as const,
    queryFn: async () => {
      if (!publicClient) throw new Error('PublicClient is required');
      return getTaskManagerAddress(publicClient, chainId);
    },
    enabled: !!publicClient && !!chainId,
    staleTime: Infinity,
  });
}

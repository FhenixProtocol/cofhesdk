import type { UseQueryResult } from '@tanstack/react-query';
import { isCofheEnabled } from '@cofhe/sdk';
import { useInternalQuery } from '@/providers';
import { useCofheChainId, useCofhePublicClient } from './useCofheConnection';

export type UseCofheEnabledReturnType = UseQueryResult<boolean, Error>;

/**
 * Whether CoFHE is enabled on the connected chain: `TaskManager.isEnabled()`, read through the SDK.
 * While it is `false`, transactions that perform FHE operations revert.
 */
export function useCofheEnabled(): UseCofheEnabledReturnType {
  const publicClient = useCofhePublicClient();
  const chainId = useCofheChainId();

  return useInternalQuery({
    queryKey: ['cofheEnabled', chainId] as const,
    queryFn: async () => {
      if (!publicClient) throw new Error('PublicClient is required');
      return isCofheEnabled(publicClient, chainId);
    },
    enabled: !!publicClient && !!chainId,
  });
}

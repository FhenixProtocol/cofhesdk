import { useCofheConnection } from '@cofhe/react';
import { useWalletClient } from 'wagmi';

export function useIsUsingBrowserWallet() {
  const { data: wagmiWalletClient } = useWalletClient();
  const { walletClient: cofheWalletClient } = useCofheConnection();

  // the true criteria is that both wallet clients are the same instance
  return wagmiWalletClient === cofheWalletClient && wagmiWalletClient !== undefined;
}

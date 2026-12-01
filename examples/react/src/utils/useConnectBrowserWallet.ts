import { useCofheContext } from '@cofhe/react/internal';
import { useCallback } from 'react';
import { useConnect, type Connector, type CreateConnectorFn } from 'wagmi';
import { injectedProvider } from './wagmi';

export const useConnectBrowserWallet = () => {
  const cofheConfig = useCofheContext().client.config;
  const { connectAsync, isPending: isConnecting } = useConnect();
  // Connect browser wallet function
  const connectBrowserWallet = useCallback(
    async (connector: Connector | CreateConnectorFn = injectedProvider) => {
      try {
        // Connect via wagmi, force to switch to the supported chain (as it can be on unsupported, in such case this will throw an error)
        await connectAsync({
          connector,
          chainId: cofheConfig.supportedChains[0].id,
        });

        // The useAutoConnectCofhe will handle reconnecting cofhe client when walletClient changes
      } catch (error) {
        console.error('Failed to connect browser wallet:', error);
        throw error;
      }
    },
    [connectAsync, cofheConfig],
  );

  return {
    connectBrowserWallet,
    isConnecting,
  };
};

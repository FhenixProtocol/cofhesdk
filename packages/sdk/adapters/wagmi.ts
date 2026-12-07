import { type PublicClient, type WalletClient } from 'viem';

/**
 * For apps built on wagmi: checks that both clients are there and returns them in the shape the other
 * adapters return. wagmi's clients are already viem clients, so they can also go to `client.connect`
 * directly.
 */
export async function WagmiAdapter(walletClient: WalletClient, publicClient: PublicClient) {
  if (!walletClient) {
    throw new Error('WalletClient is required');
  }

  if (!publicClient) {
    throw new Error('PublicClient is required');
  }

  // Wagmi provides real viem clients, so we just pass them through
  return {
    publicClient,
    walletClient,
  };
}

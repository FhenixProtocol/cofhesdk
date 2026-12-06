import type { PublicClient, WalletClient } from 'viem';

/**
 * What every adapter returns: the two viem clients that `client.connect(publicClient, walletClient)`
 * takes.
 */
export interface AdapterResult {
  publicClient: PublicClient;
  walletClient: WalletClient;
}

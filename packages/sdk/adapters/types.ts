import type { PublicClient, WalletClient } from 'viem';

/**
 * What every adapter returns: the two viem clients that `client.connect(publicClient, walletClient)`
 * takes. Use it to type a value that holds an adapter's result, or as the return type of an adapter
 * you write for another wallet library.
 */
export interface AdapterResult {
  publicClient: PublicClient;
  walletClient: WalletClient;
}

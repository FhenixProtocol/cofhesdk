// Reference solution: nothing is encrypted, so the contract is called directly.
import { paymentsAddress, publicClient, walletClient } from './env';
import { paymentsAbi } from './paymentsAbi';

async function main() {
  const hash = await walletClient.writeContract({
    address: paymentsAddress,
    abi: paymentsAbi,
    functionName: 'refund',
    args: ['0x0000000000000000000000000000000000000b0b', 77n],
  });
  await publicClient.waitForTransactionReceipt({ hash });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

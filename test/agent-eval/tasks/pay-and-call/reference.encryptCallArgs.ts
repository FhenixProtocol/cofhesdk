// The same task with `encryptCallArgs`: this function follows the layout it expects.
import { createCofheClient, createCofheConfig } from '@cofhe/sdk/node';
import { chains } from '@cofhe/sdk/chains';
import { paymentsAddress, publicClient, walletClient } from './env';
import { paymentsAbi } from './paymentsAbi';

async function connect() {
  const client = createCofheClient(createCofheConfig({ supportedChains: [chains.hardhat] }));
  await client.connect(publicClient as any, walletClient as any);
  return client;
}

async function main() {
  const client = await connect();

  const args = await client
    .encryptCallArgs({
      address: paymentsAddress,
      abi: paymentsAbi,
      functionName: 'payAndCall',
      args: (proof) => ['0x0000000000000000000000000000000000000b0b', 1500n, proof, '0xcafe01'],
    })
    .execute();
  const hash = await walletClient.writeContract({
    address: paymentsAddress,
    abi: paymentsAbi,
    functionName: 'payAndCall',
    args,
  });
  await publicClient.waitForTransactionReceipt({ hash });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

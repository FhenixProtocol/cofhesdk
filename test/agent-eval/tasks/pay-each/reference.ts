// Reference solution, with `encryptInputs`: it serves every function.
import { Encryptable } from '@cofhe/sdk';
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

  const [amount, amountSignature] = await client
    .encryptInputs([Encryptable.uint64(1500n)])
    .setConsumingContract(paymentsAddress)
    .execute();

  const [fee, feeSignature] = await client
    .encryptInputs([Encryptable.uint64(25n)])
    .setConsumingContract(paymentsAddress)
    .execute();
  const hash = await walletClient.writeContract({
    address: paymentsAddress,
    abi: paymentsAbi,
    functionName: 'payEach',
    args: [amount, amountSignature, fee, feeSignature],
  });
  await publicClient.waitForTransactionReceipt({ hash });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

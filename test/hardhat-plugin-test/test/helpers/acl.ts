import hre from 'hardhat';
import type { Contract } from 'ethers';
import { MockTaskManagerArtifact } from '@cofhe/mock-contracts';

/**
 * A MockACL of its own for a suite, next to the one the plugin deploys.
 *
 * MockACL is the real ACL. Compiled without the optimizer it is over the 24KB limit of a normal
 * deployment, so its code is set at a fresh address, as the plugin does for the one it deploys.
 * The first signer is its admin.
 */
export async function deployFreshAcl(): Promise<Contract> {
  const [admin] = await hre.ethers.getSigners();
  const artifact = await hre.artifacts.readArtifact('MockACL');
  const address = hre.ethers.Wallet.createRandom().address;
  await hre.network.provider.send('hardhat_setCode', [address, artifact.deployedBytecode]);
  const acl = await hre.ethers.getContractAt(artifact.abi, address);
  await (await acl['initialize(address,address)'](admin.address, MockTaskManagerArtifact.fixedAddress)).wait();
  return acl as unknown as Contract;
}

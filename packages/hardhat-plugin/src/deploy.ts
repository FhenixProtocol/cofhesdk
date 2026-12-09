import { type HardhatRuntimeEnvironment } from 'hardhat/types';
import chalk from 'chalk';
import { Contract, Wallet } from 'ethers';

import {
  MockCoFHEAddressBookArtifact,
  TaskManagerLibArtifact,
  MockTaskManagerArtifact,
  MockACLArtifact,
  ACPTimestampRevokerArtifact,
  ACPShareRegistryArtifact,
  MockERC1967ProxyArtifact,
  MockZkVerifierArtifact,
  MockThresholdNetworkArtifact,
} from '@cofhe/mock-contracts';

import {
  TASK_MANAGER_ID,
  MOCKS_ZK_VERIFIER_SIGNER_ADDRESS,
  MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY,
  MOCKS_ZK_VERIFIER_SIGNER_PRIVATE_KEY,
} from '@cofhe/sdk';
import { deployMockContractFromArtifact } from './utils';

// Deployment

/**
 * Controls deploy-mocks console output.
 * - `''`   — silent, no output
 * - `'v'`  — single summary line (default)
 * - `'vv'` — full per-contract deployment logs
 */
export type LogMocksDeploy = '' | 'v' | 'vv';

export type DeployMocksArgs = {
  gasWarning?: boolean;
  mocksDeployVerbosity?: LogMocksDeploy;
};

export const deployMocks = async (
  hre: HardhatRuntimeEnvironment,
  options: DeployMocksArgs = {
    gasWarning: true,
    mocksDeployVerbosity: 'v',
  }
) => {
  verbosity = options.mocksDeployVerbosity ?? 'v';

  // Check if network is Hardhat, if not log skip message and return
  const isHardhat = await getIsHardhat(hre);
  if (!isHardhat) {
    log('v', `cofhe-hardhat-plugin - deploy mocks - skipped on non-hardhat network ${hre.network.name}`, 0);
    return;
  }

  // Compile mock contracts before deploying so that hre.artifacts.readArtifact()
  // resolves correctly and Hardhat can decode reverts against these contracts.
  // The subtask override in index.ts adds the mock-contracts source files to the
  // compilation pipeline, so they are compiled alongside the project's own contracts.
  // Calling compile here is safe: Hardhat caches results, so a second compile
  // triggered by TASK_TEST's runSuper() will be a fast no-op.
  await hre.run('compile', { quiet: true });

  log('vv', chalk.bold('cofhe-hardhat-plugin :: deploy mocks'), 0);

  // Deploy mock contracts
  const addressBook = await deployMockAddressBook(hre);
  logDeployment('MockCoFHEAddressBook', await addressBook.getAddress());

  const taskManager = await deployMockTaskManager(hre);
  logDeployment('MockTaskManager', await taskManager.getAddress());

  await registerTaskManager(addressBook, taskManager);
  log('vv', 'TaskManager registered in CoFHEAddressBook', 2);

  const acl = await deployMockACL(hre);
  logDeployment('MockACL', await acl.getAddress());

  // ACP (ACP V3): default revoker (verification is inherited by the ACL)
  const acpRevoker = await deployMockContractFromArtifact(hre, ACPTimestampRevokerArtifact);
  logDeployment('ACPTimestampRevoker', await acpRevoker.getAddress());
  await (await acl.setDefaultRevokerContract(await acpRevoker.getAddress())).wait();
  log('vv', 'Default revoker contract set in ACL', 2);

  // ACP: on-chain hand-off for sharing ACPs
  // The production contract (upgradeable): behind a proxy, initialized with the deployer as admin
  const acpShareRegistryImpl = await deployMockContractFromArtifact(hre, ACPShareRegistryArtifact);
  const [registryAdmin] = await hre.ethers.getSigners();
  const acpShareRegistryProxy = await deployMockContractFromArtifact(hre, MockERC1967ProxyArtifact, [
    await acpShareRegistryImpl.getAddress(),
    acpShareRegistryImpl.interface.encodeFunctionData('initialize', [registryAdmin.address]),
  ]);
  const acpShareRegistry = acpShareRegistryImpl.attach(await acpShareRegistryProxy.getAddress()) as Contract;
  logDeployment('ACPShareRegistry', await acpShareRegistry.getAddress());
  await (await acl.setShareRegistry(await acpShareRegistry.getAddress())).wait();
  log('vv', 'Share registry set in ACL', 2);

  await linkTaskManagerAndACL(taskManager, acl);
  log('vv', 'ACL address set in TaskManager', 2);

  await setVerifierSigner(taskManager);
  log('vv', 'Verifier signer set', 2);

  await setDecryptResultSigner(taskManager);
  log('vv', 'Decrypt result signer set', 2);

  await fundZkVerifierSigner(hre);
  log('vv', `ZkVerifier signer (${MOCKS_ZK_VERIFIER_SIGNER_ADDRESS}) funded`, 1);

  const zkVerifierSignerBalance = await getZkVerifierSignerBalance(hre);
  log('vv', `ETH balance: ${zkVerifierSignerBalance.toString()}`, 2);

  const zkVerifier = await deployMockZkVerifier(hre);
  logDeployment('MockZkVerifier', await zkVerifier.getAddress());

  const thresholdNetwork = await deployMockThresholdNetwork(hre, taskManager, acl);
  logDeployment('MockThresholdNetwork', await thresholdNetwork.getAddress());

  // The TaskManager is placed with hardhat_setCode, so its `logOps = true` initializer never runs
  // and logging starts off. Turn it on here when the config asks for it.
  if (hre.config.cofhe.logMocks) {
    await (await taskManager.setLogOps(true)).wait();
    log('vv', 'FHE operation logs enabled', 2);
  }

  log('v', chalk.bold('cofhe-hardhat-plugin :: mocks deployed'), 0);

  if (options.gasWarning) {
    logEmpty('v');
    logWarning(
      "When using mocks, FHE operations (eg FHE.add / FHE.mul) consume extra gas replicating off-chain CoFHE work on-chain. Use hre.cofhe.getAdjustedGasUsed(receipt) or set 'cofhe.gasSummary: true' to see gas numbers with that overhead excluded.\n(Disable this warning by setting 'cofhe.gasWarning: false' in your hardhat config)",
      0
    );
  }

  logEmpty('v');
};

// Network

const getIsHardhat = async (hre: HardhatRuntimeEnvironment) => {
  return hre.network.name === 'hardhat';
};

const deployMockAddressBook = async (hre: HardhatRuntimeEnvironment) => {
  // Deploy MockCoFHEAddressBook to the address FHE.sol resolves the TaskManager through
  const addressBook = await deployMockContractFromArtifact(hre, MockCoFHEAddressBookArtifact);

  // Check if MockCoFHEAddressBook exists
  const bookExists = await addressBook.exists();
  if (!bookExists) {
    throw new Error('MockCoFHEAddressBook does not exist');
  }

  return addressBook;
};

const registerTaskManager = async (addressBook: Contract, taskManager: Contract) => {
  const setTmTx = await addressBook.setTm(TASK_MANAGER_ID, await taskManager.getAddress());
  await setTmTx.wait();
};

const deployMockTaskManager = async (hre: HardhatRuntimeEnvironment) => {
  const [signer] = await hre.ethers.getSigners();

  // MockTaskManager inherits the real TaskManager, which delegates to the TaskManagerLib library
  await deployMockContractFromArtifact(hre, TaskManagerLibArtifact);
  const taskManager = await deployMockContractFromArtifact(hre, MockTaskManagerArtifact, [], {
    TaskManagerLib: TaskManagerLibArtifact.fixedAddress,
  });

  // Initialize MockTaskManager (by signature: it also inherits the real `initialize(address, uint48)`)
  const initTx = await taskManager['initialize(address)'](signer.address);
  await initTx.wait();

  const securityZonesTx = await taskManager.setSecurityZones(0, 1);
  await securityZonesTx.wait();

  // Check if MockTaskManager exists
  const tmExists = await taskManager.exists();
  if (!tmExists) {
    throw new Error('MockTaskManager does not exist');
  }

  return taskManager;
};

const deployMockACL = async (hre: HardhatRuntimeEnvironment): Promise<Contract> => {
  // MockACL is the real ACL; initializing it sets its admin, its task manager and the EIP712 domain
  const [admin] = await hre.ethers.getSigners();
  const acl = await deployMockContractFromArtifact(hre, MockACLArtifact);
  await (await acl['initialize(address,address)'](admin.address, MockTaskManagerArtifact.fixedAddress)).wait();

  // Check if ACL exists
  const exists = await acl.exists();
  if (!exists) {
    throw new Error('MockACL does not exist');
  }

  return acl;
};

const fundZkVerifierSigner = async (hre: HardhatRuntimeEnvironment) => {
  const zkVerifierSigner = await hre.ethers.getSigner(MOCKS_ZK_VERIFIER_SIGNER_ADDRESS);
  await hre.network.provider.send('hardhat_setBalance', [
    zkVerifierSigner.address,
    '0x' + hre.ethers.parseEther('10').toString(16),
  ]);
};

const getZkVerifierSignerBalance = async (hre: HardhatRuntimeEnvironment) => {
  return hre.ethers.provider.getBalance(MOCKS_ZK_VERIFIER_SIGNER_ADDRESS);
};

const linkTaskManagerAndACL = async (taskManager: Contract, acl: Contract) => {
  const aclAddress = await acl.getAddress();
  const linkAclTx = await taskManager.setACLContract(aclAddress);
  await linkAclTx.wait();
};

const setVerifierSigner = async (taskManager: Contract) => {
  const signer = new Wallet(MOCKS_ZK_VERIFIER_SIGNER_PRIVATE_KEY);
  const setSignerTx = await taskManager.setVerifierSigner(signer.address);
  await setSignerTx.wait();
};

const setDecryptResultSigner = async (taskManager: Contract) => {
  const signer = new Wallet(MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY);
  const setSignerTx = await taskManager.setDecryptResultSigner(signer.address);
  await setSignerTx.wait();
};

const deployMockZkVerifier = async (hre: HardhatRuntimeEnvironment) => {
  const zkVerifier = await deployMockContractFromArtifact(hre, MockZkVerifierArtifact);

  const zkVerifierExists = await zkVerifier.exists();
  if (!zkVerifierExists) {
    throw new Error('MockZkVerifier does not exist');
  }

  return zkVerifier;
};

const deployMockThresholdNetwork = async (hre: HardhatRuntimeEnvironment, taskManager: Contract, acl: Contract) => {
  const thresholdNetwork = await deployMockContractFromArtifact(hre, MockThresholdNetworkArtifact);

  // Initialize MockThresholdNetwork
  const initTx = await thresholdNetwork.initialize(await taskManager.getAddress(), await acl.getAddress());
  await initTx.wait();

  // Check if MockThresholdNetwork exists
  const exists = await thresholdNetwork.exists();
  if (!exists) {
    throw new Error('MockThresholdNetwork does not exist');
  }

  return thresholdNetwork;
};

// Logging

let verbosity: LogMocksDeploy = 'v';

/**
 * Emit a green ✓ line at `minVerbosity` or above.
 * - `minVerbosity = 'v'`  → prints for both 'v' and 'vv'
 * - `minVerbosity = 'vv'` → prints only for 'vv'
 */
const log = (minVerbosity: 'v' | 'vv', message: string, indent = 1) => {
  if (verbosity === '') return;
  if (minVerbosity === 'vv' && verbosity !== 'vv') return;
  console.log(chalk.green(`${'  '.repeat(indent)}✓ ${message}`));
};

const logEmpty = (minVerbosity: 'v' | 'vv' = 'v') => {
  if (verbosity === '') return;
  if (minVerbosity === 'vv' && verbosity !== 'vv') return;
  console.log('');
};

const logWarning = (message: string, indent = 1) => {
  if (verbosity === '') return;
  console.log(chalk.bold(chalk.yellow(`${'  '.repeat(indent)}⚠ NOTE:`)), message);
};

const logDeployment = (contractName: string, address: string) => {
  if (verbosity !== 'vv') return;
  const paddedName = `${contractName} deployed`.padEnd(36);
  console.log(chalk.green(`  ✓ ${paddedName} ${chalk.bold(address)}`));
};

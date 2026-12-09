import type { ArtifactManager } from 'hardhat/types/artifacts';
import type { PublicClient, WalletClient } from 'viem';
import { createTestClient, custom, encodeFunctionData } from 'viem';
import chalk from 'chalk';
import { privateKeyToAccount } from 'viem/accounts';

import {
  ACPShareRegistryArtifact,
  MockACLArtifact,
  MockCoFHEAddressBookArtifact,
  MockTaskManagerArtifact,
  MockThresholdNetworkArtifact,
  TaskManagerLibArtifact,
} from '@cofhe/mock-contracts';
import {
  COFHE_ADDRESS_BOOK_ADDRESS,
  TASK_MANAGER_ID,
  MOCKS_TASK_MANAGER_ADDRESS,
  MOCKS_ZK_VERIFIER_ADDRESS,
  MOCKS_ZK_VERIFIER_SIGNER_ADDRESS,
  MOCKS_ZK_VERIFIER_SIGNER_PRIVATE_KEY,
  MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY,
  MOCKS_THRESHOLD_NETWORK_ADDRESS,
} from '@cofhe/sdk';

/**
 * Controls deploy-mocks console output.
 * - `''`   — silent, no output
 * - `'v'`  — single summary line (default)
 * - `'vv'` — full per-contract deployment logs
 */
export type LogMocksDeploy = '' | 'v' | 'vv';

/** Keyed map of deployed mock contract addresses returned by `deployMocks`. */
export type DeployedMockContracts = {
  MockCoFHEAddressBook: `0x${string}`;
  MockTaskManager: `0x${string}`;
  MockACL: `0x${string}`;
  ACPTimestampRevoker: `0x${string}`;
  ACPShareRegistry: `0x${string}`;
  MockZkVerifier: `0x${string}`;
  MockThresholdNetwork: `0x${string}`;
};

export type DeployMocksArgs = {
  gasWarning?: boolean;
  mocksDeployVerbosity?: LogMocksDeploy;
  logMocks?: boolean;
};

export type DeployContext = {
  publicClient: PublicClient;
  walletClient: WalletClient;
  artifacts: ArtifactManager;
};

let verbosity: LogMocksDeploy = 'v';

// ─── Public entrypoint ────────────────────────────────────────────────────────

/**
 * Returns true when the provider supports Hardhat-specific RPC methods (i.e.
 * it is an in-process Hardhat / EDR network, or localcofhe).
 */
async function isLocalHardhatNetwork(publicClient: PublicClient): Promise<boolean> {
  try {
    await (publicClient as any).request({ method: 'hardhat_metadata', params: [] });
    return true;
  } catch {
    return false;
  }
}

export async function deployMocks(ctx: DeployContext, options: DeployMocksArgs = {}): Promise<DeployedMockContracts> {
  const { gasWarning = true } = options;
  verbosity = options.mocksDeployVerbosity ?? 'v';

  if (!(await isLocalHardhatNetwork(ctx.publicClient))) {
    log('v', `cofhe-hardhat-3-plugin - deploy mocks - skipped on non-hardhat network`, 0);
    return {} as DeployedMockContracts;
  }

  log('vv', chalk.bold('cofhe-hardhat-3-plugin :: deploy mocks'), 0);

  // 0. Deploy CoFHEAddressBook to the address FHE.sol resolves the TaskManager through
  await deployFixed(ctx.publicClient, 'MockCoFHEAddressBook', COFHE_ADDRESS_BOOK_ADDRESS, ctx.artifacts);
  logDeployment('MockCoFHEAddressBook', COFHE_ADDRESS_BOOK_ADDRESS);

  // 1. Deploy TaskManager to its fixed address. It inherits the real TaskManager, which delegates
  //    to the TaskManagerLib library, so that goes first and the task manager is linked against it.
  await deployFixed(ctx.publicClient, 'TaskManagerLib', TaskManagerLibArtifact.fixedAddress, ctx.artifacts);
  await deployFixed(ctx.publicClient, 'MockTaskManager', MOCKS_TASK_MANAGER_ADDRESS, ctx.artifacts, {
    TaskManagerLib: TaskManagerLibArtifact.fixedAddress,
  });
  logDeployment('MockTaskManager', MOCKS_TASK_MANAGER_ADDRESS);

  // 2. Initialize TaskManager — owner = first connected account
  const [account] = await ctx.walletClient.getAddresses();
  await ctx.walletClient.writeContract({
    address: MOCKS_TASK_MANAGER_ADDRESS,
    abi: MockTaskManagerArtifact.abi,
    functionName: 'MOCK_initialize',
    args: [account],
    account,
    chain: null,
  });

  // 2b. Register TaskManager in the CoFHEAddressBook
  await ctx.walletClient.writeContract({
    address: COFHE_ADDRESS_BOOK_ADDRESS,
    abi: MockCoFHEAddressBookArtifact.abi,
    functionName: 'setTm',
    args: [TASK_MANAGER_ID, MOCKS_TASK_MANAGER_ADDRESS],
    account,
    chain: null,
  });
  log('vv', 'TaskManager registered in CoFHEAddressBook', 2);

  // 3. Configure security zones
  await ctx.walletClient.writeContract({
    address: MOCKS_TASK_MANAGER_ADDRESS,
    abi: MockTaskManagerArtifact.abi,
    functionName: 'setSecurityZones',
    args: [0, 1],
    account,
    chain: null,
  });

  // 4. Deploy MockACL normally so its EIP-712 constructor runs
  // MockACL is the real ACL. Without the optimizer it is over the 24KB limit of a normal
  // deployment, so its code is set at a fixed address too. Initializing it sets its admin, its
  // task manager and the EIP712 domain.
  const aclAddress = MockACLArtifact.fixedAddress as `0x${string}`;
  await deployFixed(ctx.publicClient, 'MockACL', aclAddress, ctx.artifacts);
  logDeployment('MockACL', aclAddress);

  await ctx.walletClient.writeContract({
    address: aclAddress,
    abi: MockACLArtifact.abi,
    functionName: 'MOCK_initialize',
    args: [account, MOCKS_TASK_MANAGER_ADDRESS],
    account,
    chain: null,
  });
  log('vv', 'ACL initialized with the TaskManager address', 2);

  // 5. Link ACL into TaskManager
  await ctx.walletClient.writeContract({
    address: MOCKS_TASK_MANAGER_ADDRESS,
    abi: MockTaskManagerArtifact.abi,
    functionName: 'setACLContract',
    args: [aclAddress],
    account,
    chain: null,
  });
  log('vv', 'ACL address set in TaskManager', 2);

  // 5a. Link TaskManager into ACL

  // 5b. ACP (ACP V3): default revoker (verification is inherited by the ACL)
  const acpRevokerAddress = await deployVariable(ctx, 'ACPTimestampRevoker', []);
  logDeployment('ACPTimestampRevoker', acpRevokerAddress);
  await ctx.walletClient.writeContract({
    address: aclAddress,
    abi: MockACLArtifact.abi,
    functionName: 'setDefaultRevokerContract',
    args: [acpRevokerAddress],
    account,
    chain: null,
  });
  log('vv', 'Default revoker contract set in ACL', 2);

  // 5c. ACP: on-chain hand-off for sharing ACPs
  // The production contract (upgradeable): behind a proxy, initialized with the deployer as admin
  const acpShareRegistryImpl = await deployVariable(ctx, 'ACPShareRegistry', []);
  const acpShareRegistryAddress = await deployVariable(ctx, 'MockERC1967Proxy', [
    acpShareRegistryImpl,
    encodeFunctionData({ abi: ACPShareRegistryArtifact.abi, functionName: 'initialize', args: [account] }),
  ]);
  logDeployment('ACPShareRegistry', acpShareRegistryAddress);
  await ctx.walletClient.writeContract({
    address: aclAddress,
    abi: MockACLArtifact.abi,
    functionName: 'setShareRegistry',
    args: [acpShareRegistryAddress],
    account,
    chain: null,
  });
  log('vv', 'Share registry set in ACL', 2);

  // 6. Set ZkVerifier signer (the key is well-known and shared with the SDK)
  const verifierSigner = privateKeyToAccount(MOCKS_ZK_VERIFIER_SIGNER_PRIVATE_KEY);
  await ctx.walletClient.writeContract({
    address: MOCKS_TASK_MANAGER_ADDRESS,
    abi: MockTaskManagerArtifact.abi,
    functionName: 'setVerifierSigner',
    args: [verifierSigner.address],
    account,
    chain: null,
  });
  log('vv', 'Verifier signer set', 2);

  // 7. Set decrypt result signer
  const decryptSigner = privateKeyToAccount(MOCKS_DECRYPT_RESULT_SIGNER_PRIVATE_KEY);
  await ctx.walletClient.writeContract({
    address: MOCKS_TASK_MANAGER_ADDRESS,
    abi: MockTaskManagerArtifact.abi,
    functionName: 'setDecryptResultSigner',
    args: [decryptSigner.address],
    account,
    chain: null,
  });
  log('vv', 'Decrypt result signer set', 2);

  // 8. Fund the ZkVerifier signer account so it can send transactions.
  //    We create a testClient on-the-fly from the publicClient's transport.
  const testClient = createTestClient({
    mode: 'hardhat',
    transport: custom(ctx.publicClient.transport as any),
  });
  await testClient.setBalance({
    address: MOCKS_ZK_VERIFIER_SIGNER_ADDRESS,
    value: BigInt('10000000000000000000'), // 10 ETH
  });
  log('vv', `ZkVerifier signer (${MOCKS_ZK_VERIFIER_SIGNER_ADDRESS}) funded`, 1);

  const zkVerifierBalance = await ctx.publicClient.getBalance({ address: MOCKS_ZK_VERIFIER_SIGNER_ADDRESS });
  log('vv', `ETH balance: ${zkVerifierBalance.toString()}`, 2);

  // 9. Deploy MockZkVerifier to its fixed address
  await deployFixed(ctx.publicClient, 'MockZkVerifier', MOCKS_ZK_VERIFIER_ADDRESS, ctx.artifacts);
  logDeployment('MockZkVerifier', MOCKS_ZK_VERIFIER_ADDRESS);

  // 10. Deploy MockThresholdNetwork to its fixed address + initialize
  await deployFixed(ctx.publicClient, 'MockThresholdNetwork', MockThresholdNetworkArtifact.fixedAddress, ctx.artifacts);
  logDeployment('MockThresholdNetwork', MockThresholdNetworkArtifact.fixedAddress);
  await ctx.walletClient.writeContract({
    address: MockThresholdNetworkArtifact.fixedAddress as `0x${string}`,
    abi: MockThresholdNetworkArtifact.abi,
    functionName: 'initialize',
    args: [MOCKS_TASK_MANAGER_ADDRESS, aclAddress],
    account,
    chain: null,
  });

  // The TaskManager is placed with hardhat_setCode, so its `logOps = true` initializer never runs
  // and logging starts off. Turn it on here when the config asks for it.
  if (options.logMocks) {
    await ctx.walletClient.writeContract({
      address: MOCKS_TASK_MANAGER_ADDRESS,
      abi: MockTaskManagerArtifact.abi,
      functionName: 'setLogOps',
      args: [true],
      account,
      chain: null,
    });
    log('vv', 'FHE operation logs enabled', 2);
  }

  log('v', chalk.bold('cofhe-hardhat-3-plugin :: mocks deployed'), 0);

  if (gasWarning) {
    logEmpty('v');
    logWarning(
      'When using mocks, FHE operations consume extra gas replicating off-chain CoFHE work on-chain. ' +
        "Use conn.cofhe.getAdjustedGasUsed(receipt) or set 'cofhe.gasSummary: true' to see gas numbers with that overhead excluded.\n" +
        "(Disable this warning by setting 'cofhe.gasWarning: false' in your Hardhat config)",
      0
    );
  }

  logEmpty('v');

  return {
    MockCoFHEAddressBook: COFHE_ADDRESS_BOOK_ADDRESS,
    MockTaskManager: MOCKS_TASK_MANAGER_ADDRESS,
    MockACL: aclAddress,
    ACPTimestampRevoker: acpRevokerAddress,
    ACPShareRegistry: acpShareRegistryAddress,
    MockZkVerifier: MOCKS_ZK_VERIFIER_ADDRESS,
    MockThresholdNetwork: MOCKS_THRESHOLD_NETWORK_ADDRESS,
  };
}

// ─── Deployment helpers ───────────────────────────────────────────────────────

type LinkReferences = Record<string, Record<string, { start: number; length: number }[]>>;

/** Fills the library placeholders in a compiled contract's runtime bytecode. */
function linkBytecode(bytecode: string, linkReferences: LinkReferences | undefined, libraries: Record<string, string>) {
  let linked = bytecode;
  for (const fileReferences of Object.values(linkReferences ?? {})) {
    for (const [libraryName, references] of Object.entries(fileReferences)) {
      const address = libraries[libraryName];
      if (address == null) throw new Error(`No address given for library ${libraryName}`);
      for (const { start, length } of references) {
        linked =
          linked.slice(0, 2 + start * 2) + address.slice(2).toLowerCase() + linked.slice(2 + (start + length) * 2);
      }
    }
  }
  return linked;
}

/**
 * Sets compiled bytecode at a fixed address via hardhat_setCode.
 * @param libraries Addresses of the libraries the contract is linked against, by library name.
 */
async function deployFixed(
  publicClient: PublicClient,
  contractName: string,
  fixedAddress: string,
  artifactManager: ArtifactManager,
  libraries: Record<string, string> = {}
): Promise<void> {
  const { deployedBytecode, deployedLinkReferences } = await artifactManager.readArtifact(contractName);
  await (publicClient as any).request({
    method: 'hardhat_setCode',
    params: [fixedAddress, linkBytecode(deployedBytecode, deployedLinkReferences, libraries)],
  });
}

/** Deploys a contract by name and returns its deployed address. */
async function deployVariable(
  ctx: DeployContext,
  contractName: string,
  constructorArgs: readonly unknown[]
): Promise<`0x${string}`> {
  const [account] = await ctx.walletClient.getAddresses();
  const { abi, bytecode } = await ctx.artifacts.readArtifact(contractName);

  const hash = await ctx.walletClient.deployContract({
    abi,
    bytecode: bytecode as `0x${string}`,
    args: constructorArgs as unknown[],
    account,
    chain: null,
  });

  const receipt = await ctx.publicClient.waitForTransactionReceipt({ hash });

  if (!receipt.contractAddress) {
    throw new Error('deployVariable: no contractAddress in receipt');
  }

  return receipt.contractAddress;
}

// ─── Logging ──────────────────────────────────────────────────────────────────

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

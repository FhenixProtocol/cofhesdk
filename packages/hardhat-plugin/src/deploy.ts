import { type HardhatRuntimeEnvironment } from 'hardhat/types';
import chalk from 'chalk';
import { Contract } from 'ethers';

import { deployMockStack, type MockDeployHost } from '@cofhe/mock-contracts';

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

  // The deployment itself is shared with the Hardhat 3 plugin; this supplies the chain operations.
  const [admin] = await hre.ethers.getSigners();
  const host: MockDeployHost = {
    admin: admin.address,
    readArtifact: (contractName) => hre.artifacts.readArtifact(contractName),
    setCode: (address, code) => hre.network.provider.send('hardhat_setCode', [address, code]),
    setBalance: (address, wei) => hre.network.provider.send('hardhat_setBalance', [address, '0x' + wei.toString(16)]),
    write: async ({ address, abi, functionName, args }) => {
      const tx = await new Contract(address, abi, admin).getFunction(functionName)(...args);
      await tx.wait();
    },
    read: ({ address, abi, functionName, args }) =>
      new Contract(address, abi, admin).getFunction(functionName).staticCall(...args),
    onDeployed: logDeployment,
    onNote: (message) => log('vv', message, 2),
  };
  await deployMockStack(host, { logMocks: hre.config.cofhe.logMocks });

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

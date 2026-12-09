import type { ArtifactManager } from 'hardhat/types/artifacts';
import type { PublicClient, WalletClient } from 'viem';
import { createTestClient, custom } from 'viem';
import chalk from 'chalk';

import { deployMockStack, type MockDeployHost } from '@cofhe/mock-contracts';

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

  // The deployment itself is shared with the Hardhat 2 plugin; this supplies the chain operations.
  const [account] = await ctx.walletClient.getAddresses();
  const testClient = createTestClient({
    mode: 'hardhat',
    transport: custom(ctx.publicClient.transport as any),
  });
  const host: MockDeployHost = {
    admin: account,
    readArtifact: (contractName) => ctx.artifacts.readArtifact(contractName) as any,
    setCode: (address, code) =>
      (ctx.publicClient as any).request({ method: 'hardhat_setCode', params: [address, code] }),
    setBalance: (address, value) => testClient.setBalance({ address: address as `0x${string}`, value }),
    write: async ({ address, abi, functionName, args }) => {
      const hash = await ctx.walletClient.writeContract({
        address: address as `0x${string}`,
        abi,
        functionName,
        args: args as unknown[],
        account,
        chain: null,
      });
      await ctx.publicClient.waitForTransactionReceipt({ hash });
    },
    read: ({ address, abi, functionName, args }) =>
      ctx.publicClient.readContract({ address: address as `0x${string}`, abi, functionName, args: args as unknown[] }),
    onDeployed: logDeployment,
    onNote: (message) => log('vv', message, 2),
  };
  const deployed = await deployMockStack(host, { logMocks: options.logMocks });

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
    MockCoFHEAddressBook: deployed.MockCoFHEAddressBook,
    MockTaskManager: deployed.MockTaskManager,
    MockACL: deployed.MockACL,
    ACPTimestampRevoker: deployed.ACPTimestampRevoker,
    ACPShareRegistry: deployed.ACPShareRegistry,
    MockZkVerifier: deployed.MockZkVerifier,
    MockThresholdNetwork: deployed.MockThresholdNetwork,
  };
}

// ─── Deployment helpers ───────────────────────────────────────────────────────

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

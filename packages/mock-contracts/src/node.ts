import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, http, type Abi } from 'viem';

import { deployMockStack, type DeployedMockAddresses, type LinkReferences, type MockDeployHost } from './deploy';

/** Chain id of the local node. The SDK's `hardhat` chain uses it, and treats that chain as mocked. */
export const MOCK_NODE_CHAIN_ID = 31337;

export type DeployMocksToNodeOptions = {
  /** Turn on the `FHE.*` operation logs of the task manager. They print in the node's output. */
  logMocks?: boolean;
  /** Called as each contract is placed. */
  onDeployed?: (contractName: string, address: string) => void;
};

export type MockNodeDeployment = {
  /** The account that deployed the mocks and holds every task manager role: the node's first account. */
  admin: `0x${string}`;
  addresses: DeployedMockAddresses;
  /** Chain id of the node. The SDK's `hardhat` chain expects 31337. */
  chainId: number;
};

type MockBytecode = Record<string, { deployedBytecode: string; deployedLinkReferences?: LinkReferences }>;

/** The mocks' runtime bytecode, written next to this file when the package is built. */
function readMockBytecode(): MockBytecode {
  const path = fileURLToPath(new URL('./mock-bytecode.json', import.meta.url));
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(
      `@cofhe/mock-contracts: ${path} is missing. It is written by the package build, which needs Foundry (forge).`
    );
  }
}

/**
 * Deploys the CoFHE mocks to a local node that is already running.
 *
 * The node must support `hardhat_setCode` and `hardhat_setBalance` (Anvil and the Hardhat node
 * do) and have an unlocked first account, which becomes admin of the mocks.
 */
export async function deployMocksToNode(
  rpcUrl: string,
  options: DeployMocksToNodeOptions = {}
): Promise<MockNodeDeployment> {
  const bytecode = readMockBytecode();
  const publicClient = createPublicClient({ transport: http(rpcUrl) });
  const rpc = (method: string, params: unknown[]) => (publicClient as any).request({ method, params });
  if (!(await isRpcUp(rpcUrl))) {
    throw new Error(
      `No node answers at ${rpcUrl}. Start one (cofhe-mocks node, anvil, npx hardhat node) or pass its URL.`
    );
  }
  const chainId = Number(await rpc('eth_chainId', []));
  const [admin] = (await rpc('eth_accounts', [])) as `0x${string}`[];
  if (admin == null) throw new Error(`The node at ${rpcUrl} has no unlocked account to deploy the mocks from.`);
  const walletClient = createWalletClient({ transport: http(rpcUrl), account: admin });

  const host: MockDeployHost = {
    admin,
    readArtifact: async (contractName) => {
      const artifact = bytecode[contractName];
      if (artifact == null) throw new Error(`No bytecode for ${contractName} in mock-bytecode.json`);
      return artifact;
    },
    setCode: (address, code) => rpc('hardhat_setCode', [address, code]),
    setBalance: (address, wei) => rpc('hardhat_setBalance', [address, '0x' + wei.toString(16)]),
    write: async ({ address, abi, functionName, args }) => {
      const hash = await walletClient.writeContract({
        address: address as `0x${string}`,
        abi: abi as Abi,
        functionName,
        args: args as unknown[],
        chain: null,
      });
      await publicClient.waitForTransactionReceipt({ hash });
    },
    read: ({ address, abi, functionName, args }) =>
      publicClient.readContract({
        address: address as `0x${string}`,
        abi: abi as Abi,
        functionName,
        args: args as unknown[],
      }),
    onDeployed: options.onDeployed,
  };

  const addresses = await deployMockStack(host, { logMocks: options.logMocks });
  return { admin, addresses, chainId };
}

export type StartMockNodeOptions = DeployMocksToNodeOptions & {
  /** Port for the node. Default 8545. */
  port?: number;
  /** Extra arguments for `anvil`, after the port and chain id. */
  anvilArgs?: string[];
  /** Where Anvil's own output goes. Default `'ignore'`. */
  stdio?: 'inherit' | 'ignore';
};

export type MockNode = MockNodeDeployment & {
  rpcUrl: string;
  /** Stops the node. */
  stop: () => void;
};

async function isRpcUp(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_chainId', params: [], id: 1 }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForNode(url: string, anvil: ChildProcess, failure: () => Error | undefined): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < 15_000) {
    const error = failure();
    if (error) throw error;
    if (anvil.exitCode != null) throw new Error(`anvil exited with code ${anvil.exitCode} before it was ready`);
    if (await isRpcUp(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('anvil did not start within 15s');
}

/**
 * Starts an Anvil node with the CoFHE mocks deployed, for work that needs a chain that outlives
 * one test run: a frontend in development, a script, an agent.
 *
 * The chain id is 31337, the SDK's `hardhat` chain, so a client created with that chain talks to
 * the mocks: `createCofheConfig({ supportedChains: [hardhat] })`. Needs Foundry's `anvil` on PATH.
 */
export async function startMockNode(options: StartMockNodeOptions = {}): Promise<MockNode> {
  const port = options.port ?? 8545;
  const rpcUrl = `http://127.0.0.1:${port}`;

  if (await isRpcUp(rpcUrl)) {
    throw new Error(`A node already answers on ${rpcUrl}. Stop it, or pass another port.`);
  }

  let spawnError: Error | undefined;
  const anvil = spawn(
    'anvil',
    ['--port', String(port), '--chain-id', String(MOCK_NODE_CHAIN_ID), ...(options.anvilArgs ?? [])],
    { stdio: options.stdio ?? 'ignore' }
  );
  anvil.on('error', (error: NodeJS.ErrnoException) => {
    spawnError =
      error.code === 'ENOENT'
        ? new Error('anvil was not found. Install Foundry (https://getfoundry.sh) to run the mock node.')
        : error;
  });
  const stop = () => {
    anvil.kill('SIGTERM');
  };

  try {
    await waitForNode(rpcUrl, anvil, () => spawnError);
    const deployment = await deployMocksToNode(rpcUrl, options);
    return { ...deployment, rpcUrl, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

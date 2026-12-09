#!/usr/bin/env node
import { deployMocksToNode, startMockNode, MOCK_NODE_CHAIN_ID } from './node';

const HELP = `cofhe-mocks: a local chain with the CoFHE mock contracts

Usage
  cofhe-mocks node [--port 8545] [--log-ops] [-- <anvil args>]
      Start an Anvil node (chain id ${MOCK_NODE_CHAIN_ID}) with the mocks deployed, and keep it running.

  cofhe-mocks deploy [--rpc-url http://127.0.0.1:8545] [--log-ops]
      Deploy the mocks to a local node that is already running (Anvil or Hardhat).

Options
  --port <n>       Port for the node (node only). Default 8545.
  --rpc-url <url>  Node to deploy to (deploy only). Default http://127.0.0.1:8545.
  --log-ops        Print each FHE operation the mocks compute, in the node's output.
  --json           Print the result as one line of JSON, for scripts and agents.
  -h, --help       Show this help.

Connect the SDK with the "hardhat" chain from @cofhe/sdk/chains: it has chain id ${MOCK_NODE_CHAIN_ID}
and tells the client to use the mocks.

Needs Foundry (anvil) for "node". Hardhat users can run "npx hardhat node" instead: the
@cofhe/hardhat-plugin deploys the same mocks there.`;

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

function report(
  json: boolean,
  result: { rpcUrl: string; chainId: number; admin: string; addresses: Record<string, string> }
) {
  if (json) {
    console.log(JSON.stringify(result));
    return;
  }
  console.log(`\nCoFHE mocks deployed on ${result.rpcUrl} (chain id ${result.chainId})\n`);
  for (const [name, address] of Object.entries(result.addresses)) {
    console.log(`  ${name.padEnd(22)} ${address}`);
  }
  console.log(`\n  Admin (holds every TaskManager role): ${result.admin}`);
  console.log(`\nConnect the SDK:`);
  console.log(`  import { hardhat } from '@cofhe/sdk/chains';`);
  console.log(`  createCofheConfig({ supportedChains: [hardhat] });`);
}

async function main() {
  const argv = process.argv.slice(2);
  const separator = argv.indexOf('--');
  const args = separator === -1 ? argv : argv.slice(0, separator);
  const anvilArgs = separator === -1 ? [] : argv.slice(separator + 1);
  const command = args[0];
  const json = args.includes('--json');
  const logMocks = args.includes('--log-ops');

  if (command == null || args.includes('-h') || args.includes('--help')) {
    console.log(HELP);
    return;
  }

  if (command === 'node') {
    const port = Number(option(args, '--port') ?? 8545);
    // With --json, stdout carries only the JSON line; Anvil's own output would break that.
    const node = await startMockNode({ port, logMocks, anvilArgs, stdio: json ? 'ignore' : 'inherit' });
    report(json, node);
    if (!json) console.log(`\nRunning. Press Ctrl+C to stop.`);
    const shutdown = () => {
      node.stop();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return;
  }

  if (command === 'deploy') {
    const rpcUrl = option(args, '--rpc-url') ?? 'http://127.0.0.1:8545';
    const deployment = await deployMocksToNode(rpcUrl, { logMocks });
    report(json, { rpcUrl, ...deployment });
    if (deployment.chainId !== MOCK_NODE_CHAIN_ID) {
      console.error(
        `\nNote: this node has chain id ${deployment.chainId}. The SDK's "hardhat" chain is ${MOCK_NODE_CHAIN_ID}; ` +
          `start the node with that chain id for the SDK to use the mocks.`
      );
    }
    return;
  }

  console.error(`Unknown command "${command}".\n\n${HELP}`);
  process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

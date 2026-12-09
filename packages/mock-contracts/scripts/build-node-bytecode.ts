// Writes dist/mock-bytecode.json: the runtime bytecode of the contracts `deployMockStack` places,
// as forge compiled them. The local node (src/node.ts, the `cofhe-mocks` command) deploys from it,
// since outside a Hardhat or Foundry project nothing else compiles the mocks.
//
// It is build output, not source: it goes to dist/ and is not committed.
import * as fs from 'fs';

const CONTRACTS = [
  'MockCoFHEAddressBook',
  'TaskManagerLib',
  'MockTaskManager',
  'MockACL',
  'MockZkVerifier',
  'MockThresholdNetwork',
];

const bytecode: Record<string, { deployedBytecode: string; deployedLinkReferences: unknown }> = {};
for (const name of CONTRACTS) {
  const artifact = JSON.parse(fs.readFileSync(`out/${name}.sol/${name}.json`, 'utf8'));
  bytecode[name] = {
    deployedBytecode: artifact.deployedBytecode.object,
    deployedLinkReferences: artifact.deployedBytecode.linkReferences ?? {},
  };
}

fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/mock-bytecode.json', JSON.stringify(bytecode));
console.log(`[mock-contracts] wrote dist/mock-bytecode.json (${CONTRACTS.length} contracts)`);

#!/usr/bin/env node
// Keeps the SDK's test fixture, packages/sdk/abi/test/TestABI.generated.ts, equal to the compiled
// contracts/ABITest.sol. Expects `forge build` to have run.
//   (no flag)  rewrite the fixture. The build does this.
//   --check    fail if the fixture differs. The tests do this.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = resolve(packageRoot, 'out/ABITest.sol');
const target = resolve(packageRoot, '../sdk/abi/test/TestABI.generated.ts');

// Export name -> contract in ABITest.sol.
const contracts = {
  ExpectedLayoutABI: 'ExpectedLayout',
  BrokenLayoutDetectableABI: 'BrokenLayoutDetectable',
  BrokenLayoutUndetectableABI: 'BrokenLayoutUndetectable',
  NoEncryptedInputsABI: 'NoEncryptedInputs',
  CompiledTestABI: 'ABITest',
};

const lines = [
  '// Generated from packages/mock-contracts/contracts/ABITest.sol by the build of @cofhe/mock-contracts. Do not edit.',
  '// The contract says what each group is and why each function is in it.',
  '',
];
for (const [exportName, contract] of Object.entries(contracts)) {
  const { abi } = JSON.parse(readFileSync(resolve(artifacts, `${contract}.json`), 'utf8'));
  lines.push(`/** The ABI of \`${contract}\` in ABITest.sol. */`);
  lines.push(`export const ${exportName} = ${JSON.stringify(abi)} as const;`, '');
}
const source = await prettier.format(lines.join('\n'), {
  ...(await prettier.resolveConfig(target)),
  filepath: target,
});

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(target, 'utf8');
  } catch {
    // A missing fixture is reported as a stale one.
  }
  if (current !== source) {
    console.error(
      '[mock-contracts] packages/sdk/abi/test/TestABI.generated.ts does not match contracts/ABITest.sol.\n' +
        'Build @cofhe/mock-contracts and commit the file.'
    );
    process.exit(1);
  }
} else {
  writeFileSync(target, source);
}

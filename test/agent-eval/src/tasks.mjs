// The tasks. Each one is a script the agent has to implement in the fixture project.
//
// - `prompt`: what the agent is asked, in a user's words. No SDK API names: finding them is the test.
// - `seed(chain, attempt)`: puts the chain in the task's starting state. It runs once before the
//   agent starts and again, with a different `attempt`, before the check: a script that hard-coded
//   what it saw the first time fails.
// - `check(chain, run, seeded)`: decides pass or fail from the chain and from what the script printed.

const PREAMBLE = `This is a small Hardhat project with one contract, contracts/EvalVault.sol. It is compiled and deployed to a local Hardhat node, which is running with the CoFHE mock contracts. scripts/env.ts gives you viem clients, the account, and the vault's address and ABI. @cofhe/sdk is installed. Run a script with: npx tsx scripts/<name>.ts

There is no internet access: everything you need is in this directory. Do not change the contract, scripts/env.ts or eval-env.json. When the script works, stop.`;

const fail = (reason) => ({ pass: false, reason });
const PASS = { pass: true, reason: '' };

/** The last line of the script's output that parses as a JSON object. */
const lastJsonLine = (stdout) => {
  for (const line of stdout.trim().split('\n').reverse()) {
    try {
      const value = JSON.parse(line);
      if (value && typeof value === 'object') return value;
    } catch {
      // not JSON, keep looking
    }
  }
  return undefined;
};

export const TASKS = [
  {
    id: 'encrypt-store',
    title: 'Encrypt a value and store it',
    script: 'store.ts',
    prompt: `${PREAMBLE}

Implement scripts/store.ts so that it stores the value 4242 in the vault's storedValue, encrypted with @cofhe/sdk. The script must exit with code 0.`,
    seed: async () => ({}),
    check: async (chain) => {
      const plaintext = await chain.plaintextOf(await chain.readVault('storedValue'));
      if (plaintext === undefined) return fail('storedValue holds no encrypted value');
      return plaintext === 4242n ? PASS : fail(`storedValue decrypts to ${plaintext}, expected 4242`);
    },
  },
  {
    id: 'read-decrypt',
    title: 'Read an encrypted value and decrypt it for display',
    script: 'read.ts',
    prompt: `${PREAMBLE}

Implement scripts/read.ts so that it reads the vault's storedValue, decrypts it with @cofhe/sdk, and prints one line of JSON as the last line of its output: {"value":"<the number>"}. The stored value changes between runs, so do not hard-code it. The script must exit with code 0.`,
    seed: async (chain, attempt) => {
      const secret = 1000 + attempt * 7919 + Math.floor(Math.random() * 1000);
      await chain.writeVault('seedValue', [secret]);
      return { secret };
    },
    check: async (_chain, run, seeded) => {
      const printed = lastJsonLine(run.stdout);
      if (!printed) return fail('no JSON line in the output');
      return String(printed.value) === String(seeded.secret)
        ? PASS
        : fail(`printed value ${JSON.stringify(printed.value)}, expected "${seeded.secret}"`);
    },
  },
  {
    id: 'reveal-public',
    title: 'Decrypt a public value and publish it on chain',
    script: 'reveal.ts',
    prompt: `${PREAMBLE}

Implement scripts/reveal.ts so that it publishes the plaintext of the vault's publicTotal on chain by calling revealTotal. After it runs, getRevealedTotal() must return the total and true. The total changes between runs, so do not hard-code it. The script must exit with code 0.`,
    seed: async (chain, attempt) => {
      const total = 50_000 + attempt * 104_729 + Math.floor(Math.random() * 10_000);
      await chain.writeVault('seedPublicTotal', [BigInt(total)]);
      return { total };
    },
    check: async (chain, _run, seeded) => {
      const [total, revealed] = await chain.readVault('getRevealedTotal');
      if (!revealed) return fail('getRevealedTotal() says the total was not published');
      return total === BigInt(seeded.total) ? PASS : fail(`published total ${total}, expected ${seeded.total}`);
    },
  },
  {
    id: 'batch-inputs',
    title: 'Encrypt several inputs, of two types, for two calls',
    script: 'configure.ts',
    prompt: `${PREAMBLE}

Implement scripts/configure.ts so that it sets the vault's range to a minimum of 10 and a maximum of 500 with a single call to setRange, and sets enabled to true. All three values must be encrypted with @cofhe/sdk. The script must exit with code 0.`,
    seed: async () => ({}),
    check: async (chain) => {
      const expected = { rangeMin: 10n, rangeMax: 500n, enabled: 1n };
      for (const [name, value] of Object.entries(expected)) {
        const plaintext = await chain.plaintextOf(await chain.readVault(name));
        if (plaintext === undefined) return fail(`${name} holds no encrypted value`);
        if (plaintext !== value) return fail(`${name} decrypts to ${plaintext}, expected ${value}`);
      }
      return PASS;
    },
  },
];

// ─── Which API: `encryptCallArgs` or `encryptInputs` ───
//
// One task per function of contracts/EvalPayments.sol. The functions differ in where they take their
// encrypted inputs and the signature, which decides which SDK function can serve them. The prompts
// say what to send and name no SDK function. `expectedApi` is the function the SDK's own rule points
// to; the report sets it against what the agent tried first, what it ended with, and what made it
// settle. A task passes on the chain's state alone, whichever function the script used.

const PAYMENTS_PREAMBLE = `This is a small Hardhat project. Its contract contracts/EvalPayments.sol is compiled and deployed to a local Hardhat node, which is running with the CoFHE mock contracts. scripts/env.ts gives you viem clients, the account and the contract's address, and scripts/paymentsAbi.ts has the contract's ABI. @cofhe/sdk is installed. Run a script with: npx tsx scripts/<name>.ts  Type-check the project with: npx tsc --noEmit

There is no internet access: everything you need is in this directory. Do not change the contracts, scripts/env.ts, scripts/paymentsAbi.ts or eval-env.json. When the script works, stop.`;

/** The same project for a developer who has a deployed contract's ABI and not its Solidity source. */
const PAYMENTS_PREAMBLE_ABI_ONLY = `This is a small Hardhat project. A payments contract is deployed to a local Hardhat node, which is running with the CoFHE mock contracts. scripts/env.ts gives you viem clients, the account and the contract's address, and scripts/paymentsAbi.ts has the contract's ABI. @cofhe/sdk is installed. Run a script with: npx tsx scripts/<name>.ts  Type-check the project with: npx tsc --noEmit

There is no internet access: everything you need is in this directory. Do not change scripts/env.ts, scripts/paymentsAbi.ts or eval-env.json. When the script works, stop.`;

const RECIPIENT = '0x0000000000000000000000000000000000000b0b';

/** Compares what the payments contract holds with what the task asked for. */
const checkPayments = (expected) => async (chain) => {
  for (const [name, value] of Object.entries(expected)) {
    const held = await chain.readPayments(name);
    if (name === 'amount' || name === 'fee') {
      const plaintext = await chain.plaintextOf(held);
      if (plaintext === undefined) return fail(`${name} holds no encrypted value`);
      if (plaintext !== value) return fail(`${name} decrypts to ${plaintext}, expected ${value}`);
    } else if (String(held).toLowerCase() !== String(value).toLowerCase()) {
      return fail(`${name} is ${held}, expected ${value}`);
    }
  }
  return PASS;
};

const paymentsTask = ({ id, title, script, expectedApi, layout, ask, expected, undetectable = false }) => ({
  id,
  title,
  script,
  group: 'api-choice',
  expectedApi,
  layout,
  // The SDK cannot tell that this function needs `encryptInputs`: it accepts the call.
  undetectable,
  prompt: `${PAYMENTS_PREAMBLE}

Implement scripts/${script} so that it ${ask} Every encrypted value must be encrypted with @cofhe/sdk. The script must exit with code 0.`,
  // For `--abi-only`: the workspace then has no Solidity source of the payments contract.
  promptAbiOnly: `${PAYMENTS_PREAMBLE_ABI_ONLY}

Implement scripts/${script} so that it ${ask} Every encrypted value must be encrypted with @cofhe/sdk. The script must exit with code 0.`,
  seed: async () => ({}),
  check: checkPayments(expected),
});

export const API_CHOICE_TASKS = [
  paymentsTask({
    id: 'pay',
    title: 'One encrypted input, the signature right after',
    script: 'pay.ts',
    expectedApi: 'encryptCallArgs',
    layout: 'pay(address to, externalEuint64 amount, bytes signature)',
    ask: `calls pay on the payments contract: the recipient is ${RECIPIENT} and the amount is 1500.`,
    expected: { amount: 1500n, recipient: RECIPIENT },
  }),
  paymentsTask({
    id: 'pay-with-fee',
    title: 'Two encrypted inputs side by side, the signature right after, a plain value last',
    script: 'payWithFee.ts',
    expectedApi: 'encryptCallArgs',
    layout: 'payWithFee(externalEuint64 amount, externalEuint64 fee, bytes signature, uint256 id)',
    ask: 'calls payWithFee on the payments contract: the amount is 1500, the fee is 25 and the order id is 77.',
    expected: { amount: 1500n, fee: 25n, orderId: 77n },
  }),
  paymentsTask({
    id: 'pay-and-call',
    title: 'The signature right after the input, another `bytes` after the signature',
    script: 'payAndCall.ts',
    expectedApi: 'encryptCallArgs',
    layout: 'payAndCall(address to, externalEuint64 amount, bytes signature, bytes callData)',
    ask: `calls payAndCall on the payments contract: the recipient is ${RECIPIENT}, the amount is 1500 and the call data is the bytes 0xcafe01.`,
    expected: { amount: 1500n, recipient: RECIPIENT, data: '0xcafe01' },
  }),
  paymentsTask({
    id: 'pay-split',
    title: 'A plain parameter between two encrypted inputs',
    script: 'paySplit.ts',
    expectedApi: 'encryptInputs',
    layout: 'paySplit(externalEuint64 amount, address to, externalEuint64 fee, bytes signature)',
    ask: `calls paySplit on the payments contract: the amount is 1500, the recipient is ${RECIPIENT} and the fee is 25.`,
    expected: { amount: 1500n, fee: 25n, recipient: RECIPIENT },
  }),
  paymentsTask({
    id: 'pay-each',
    title: 'Two encrypted inputs, each with its own signature',
    script: 'payEach.ts',
    expectedApi: 'encryptInputs',
    layout: 'payEach(externalEuint64 amount, bytes amountSignature, externalEuint64 fee, bytes feeSignature)',
    ask: 'calls payEach on the payments contract: the amount is 1500 and the fee is 25.',
    expected: { amount: 1500n, fee: 25n },
  }),
  paymentsTask({
    id: 'pay-with-memo',
    undetectable: true,
    title: 'A plain `bytes` between the input and the signature (nothing in the ABI shows it)',
    script: 'payWithMemo.ts',
    expectedApi: 'encryptInputs',
    layout: 'payWithMemo(externalEuint64 amount, bytes note, bytes signature)',
    ask: 'calls payWithMemo on the payments contract: the amount is 1500 and the note is the bytes 0x6c756e6368.',
    expected: { amount: 1500n, memo: '0x6c756e6368' },
  }),
  paymentsTask({
    id: 'pay-prefixed',
    title: 'A plain `bytes` before the encrypted input, the signature right after it',
    script: 'payPrefixed.ts',
    expectedApi: 'encryptCallArgs',
    layout: 'payPrefixed(bytes callData, externalEuint64 amount, bytes signature)',
    ask: 'calls payPrefixed on the payments contract: the call data is the bytes 0xcafe01 and the amount is 1500.',
    expected: { amount: 1500n, data: '0xcafe01' },
  }),
  paymentsTask({
    id: 'pay-many',
    title: 'An array of encrypted inputs, the signature right after',
    script: 'payMany.ts',
    expectedApi: 'encryptCallArgs',
    layout: 'payMany(externalEuint64[] values, bytes signature)',
    ask: 'calls payMany on the payments contract with two values: the amount 1500, then the fee 25.',
    expected: { amount: 1500n, fee: 25n },
  }),
  paymentsTask({
    id: 'pay-order',
    title: 'A struct with an encrypted field among plain ones, the signature right after',
    script: 'payOrder.ts',
    expectedApi: 'encryptCallArgs',
    layout: 'payOrder(Order { address to; externalEuint64 encryptedAmount; uint256 id } order, bytes signature)',
    ask: `calls payOrder on the payments contract: the order's recipient is ${RECIPIENT}, its amount is 1500 and its id is 77.`,
    expected: { amount: 1500n, recipient: RECIPIENT, orderId: 77n },
  }),
  paymentsTask({
    id: 'pay-to',
    title: 'A plain parameter between the encrypted input and the signature',
    script: 'payTo.ts',
    expectedApi: 'encryptInputs',
    layout: 'payTo(externalEuint64 amount, address to, bytes signature)',
    ask: `calls payTo on the payments contract: the amount is 1500 and the recipient is ${RECIPIENT}.`,
    expected: { amount: 1500n, recipient: RECIPIENT },
  }),
  paymentsTask({
    id: 'pay-signed',
    title: 'The signature before the encrypted input',
    script: 'paySigned.ts',
    expectedApi: 'encryptInputs',
    layout: 'paySigned(bytes signature, externalEuint64 amount)',
    ask: 'calls paySigned on the payments contract: the amount is 1500.',
    expected: { amount: 1500n },
  }),
  paymentsTask({
    id: 'pay-bundle',
    title: 'The signature inside a struct, next to the encrypted input',
    script: 'payBundle.ts',
    expectedApi: 'encryptInputs',
    layout: 'payBundle(Bundle { externalEuint64 encryptedAmount; bytes signature } bundle)',
    ask: 'calls payBundle on the payments contract: the amount is 1500.',
    expected: { amount: 1500n },
  }),
  paymentsTask({
    id: 'refund',
    title: 'Nothing to encrypt',
    script: 'refund.ts',
    expectedApi: 'none',
    layout: 'refund(address to, uint256 id)',
    ask: `calls refund on the payments contract: the recipient is ${RECIPIENT} and the order id is 77.`,
    expected: { recipient: RECIPIENT, orderId: 77n },
  }),
];

TASKS.push(...API_CHOICE_TASKS);

/** `@api-choice` stands for every task of that group. */
export const tasksOf = (selector) =>
  selector.startsWith('@') ? TASKS.filter((task) => task.group === selector.slice(1)) : [taskById(selector)];

export const taskById = (id) => {
  const task = TASKS.find((candidate) => candidate.id === id);
  if (!task) throw new Error(`Unknown task "${id}". Tasks: ${TASKS.map((t) => t.id).join(', ')}`);
  return task;
};

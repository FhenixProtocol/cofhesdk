# @cofhe/sdk

Client SDK for the Fhenix CoFHE coprocessor: encrypt contract inputs, decrypt encrypted values, manage ACPs (the permissions that allow decryption).

Full documentation: [cofhesdk.fhenix.io](https://cofhesdk.fhenix.io). React apps: use [`@cofhe/react`](https://www.npmjs.com/package/@cofhe/react). Hardhat tests: use [`@cofhe/hardhat-plugin`](https://www.npmjs.com/package/@cofhe/hardhat-plugin), which creates a connected client for you.

```bash
npm install @cofhe/sdk viem
```

## Which entrypoint

The SDK loads a TFHE WASM module that differs between Node.js and the browser, so the client is created from the entrypoint of the runtime it runs in.

| Import from           | What                                                                       | Use in                           |
| --------------------- | -------------------------------------------------------------------------- | -------------------------------- |
| `@cofhe/sdk/node`     | `createCofheConfig`, `createCofheClient`                                   | Node.js, scripts, backends       |
| `@cofhe/sdk/web`      | `createCofheConfig`, `createCofheClient`                                   | Browser                          |
| `@cofhe/sdk`          | `Encryptable`, `FheTypes`, `CofheError`, `CofheErrorCode`, all types       | Anywhere (loads no WASM)         |
| `@cofhe/sdk/chains`   | `chains` (`sepolia`, `arbSepolia`, `baseSepolia`, `hardhat`, …)            | Anywhere                         |
| `@cofhe/sdk/adapters` | `Ethers6Adapter`, `Ethers5Adapter`, `WagmiAdapter`, `HardhatSignerAdapter` | When you don't have viem clients |
| `@cofhe/sdk/acps`     | `ACPUtils` and the ACP types                                               | Advanced ACP handling            |

Never import both `/node` and `/web` in one module. `@cofhe/sdk` itself does not export `createCofheClient` or `createCofheConfig`.

## Setup

```ts
import { createCofheConfig, createCofheClient } from '@cofhe/sdk/node'; // or '@cofhe/sdk/web'
import { chains } from '@cofhe/sdk/chains';
import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';

const client = createCofheClient(createCofheConfig({ supportedChains: [chains.sepolia] }));

const publicClient = createPublicClient({ chain: sepolia, transport: http() });
const walletClient = createWalletClient({
  account: privateKeyToAccount('0x…'), // required: the SDK signs and sends as this account
  chain: sepolia,
  transport: http(),
});

await client.connect(publicClient, walletClient);
```

With ethers: `const { publicClient, walletClient } = await Ethers6Adapter(provider, signer)` from `@cofhe/sdk/adapters`.

## Encrypt inputs and send them to a contract

The rule, for any contract function that takes encrypted inputs:

1. Use `client.encryptCallArgs`. Pass it the plain values: it encrypts them and returns the arguments of the call ready to send. Do not encrypt the values first. It handles a function whose encrypted inputs sit next to each other, with the signature as a `bytes` parameter of its own right after them; other parameters may come before and after.
2. For a function in any other layout, use `client.encryptInputs`. `encryptCallArgs` refuses such a function: the compiler reports it at `functionName`, with the words "Use client.encryptInputs and pass the results the way the contract takes them." Replace the call then. Do not keep both, and do not silence the error.

```solidity
function setValue(externalEuint32 inValue, bytes memory signature) external {
  storedValue = FHE.asEuint32(inValue, signature);
  FHE.allowThis(storedValue);
  FHE.allowSender(storedValue);
}
```

`encryptCallArgs` is the way to do it. Describe the call with plain values, and it returns the arguments with the encrypted values and their signature in place:

```ts
// Plain values in. `proof` stands for the signature: put it right after the encrypted inputs.
const args = await client
  .encryptCallArgs({ address: contractAddress, abi, functionName: 'setValue', args: (proof) => [42n, proof] })
  .execute();

await walletClient.writeContract({ address: contractAddress, abi, functionName: 'setValue', args });
```

- `args` is a function. It takes `proof` and returns every argument of the call: a plain value for each encrypted input, and `proof` in the `bytes` parameter right after the encrypted inputs.
- To write `args` apart from the call, declare it with `ArgsFromProof`: `const args: ArgsFromProof<typeof abi, 'setValue'> = (proof) => [42n, proof]`. The compiler checks it as fully as args written inside the call.
- `abi` must be the JSON ABI from the compiler's output. The SDK finds the encrypted parameters by their `internalType` (`externalEuint32`, ...); with an ABI that has none it throws `INVALID_ARGUMENT`.
- The called contract is the consuming contract: the one that calls `FHE.asEuint*`, and the only one the signature works for. `.setConsumingContract(other)` overrides it.
- An array of encrypted values takes an array of plain values, and a struct takes an object: `(proof) => [[42n, 7n], proof]`, `(proof) => [{ to, amount: 100n }, proof]`.
- With ethers, spread the arguments: `contract.setValue(...args)`.

### Which functions `encryptCallArgs` handles

`encryptCallArgs` expects a function to take its encrypted inputs and their signature in a fixed layout:

1. All encrypted inputs sit next to each other, with no other parameter between them.
2. An encrypted input is an `external*` value, an array of them, or a struct with at least one inside it, however deeply nested. The struct may have plain fields too.
3. The signature is one `bytes` parameter that comes right after the last encrypted input. That is where `proof` goes, and nowhere else.
4. That one signature covers every encrypted input of the call.
5. Other parameters may come before the encrypted inputs.
6. Other parameters may come after the signature.

```solidity
// Handled. args: (proof) => [7n, 100n, 42n, proof, true]
function add(uint256 id, externalEuint32 a, externalEuint32 b, bytes memory signature, bool flag) external;

// Handled. `data` is another `bytes`, after the signature. args: (proof) => [to, 100n, proof, '0x']
function sendAndCall(address to, externalEuint64 amount, bytes memory signature, bytes memory data) external;

// Not handled: `to` sits between the encrypted inputs.
function send(externalEuint64 amount, address to, externalEuint64 fee, bytes memory signature) external;

// Not handled: `sigA` sits between the encrypted inputs, and there are two signatures.
function addEach(externalEuint32 a, bytes memory sigA, externalEuint32 b, bytes memory sigB) external;

// Not handled: the signature is a field of the struct, not a parameter of its own.
// struct Order { externalEuint64 amount; bytes signature; }
function place(Order calldata order) external;

// Not handled, and only you can tell: `note` is the `bytes` right after the encrypted input, and the
// signature comes after it. Put `proof` in `signature` and the compiler says to use `encryptInputs`.
function sendWithNote(externalEuint64 amount, bytes memory note, bytes memory signature) external;
```

`encryptCallArgs` refuses a function with encrypted inputs in any other layout, and says to use [`encryptInputs`](#when-encryptcallargs-refuses-the-function-encryptinputs) and pass the results the way the contract takes them.

The SDK cannot check one thing, because a signature is a plain `bytes` in an ABI: **whether the `bytes` after the encrypted inputs is really the signature.** For `f(externalEuint32 a, bytes data, bytes signature)` the layout says the signature is `data`, `proof` goes there, and the contract fails to verify. In your own contract, keep the signature right after the encrypted inputs. To call a contract that takes it in a later `bytes`, use `encryptInputs`.

`proof` is a placeholder. The SDK calls your function before the signature exists, to read the values. Pass `proof` on as it is: it is not a string.

What the compiler and the SDK check, and what they cannot:

The compiler reports a problem in one of two places. At `functionName` when the function itself cannot be handled, whatever the args; the args are then not checked, so this is the only error. At `args` when the function is fine and the args are not.

| The call                                                                                                                    | Compile error                             | When called                                       |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------- |
| The function has no encrypted inputs in the ABI                                                                             | at `functionName`                         | `INVALID_ARGUMENT`                                |
| The function has encrypted inputs in another layout                                                                         | at `functionName`                         | `INVALID_ARGUMENT`, saying to use `encryptInputs` |
| The name is not a function of the ABI                                                                                       | at `functionName`, from TypeScript itself | `INVALID_ARGUMENT`                                |
| `proof` is left out                                                                                                         | at `args`                                 | `INVALID_ARGUMENT`                                |
| A value of the wrong type, `proof` anywhere but in the `bytes` right after the encrypted inputs, too few or too many values | at `args`, from TypeScript itself         | `INVALID_ARGUMENT`                                |
| Every encrypted input is an empty array                                                                                     | none                                      | `INVALID_ARGUMENT`, naming the empty parameters   |
| The `bytes` right after the encrypted inputs is not the signature                                                           | none                                      | Nothing. Only the contract can tell               |

An ABI typed as `Abi`, not written out `as const`, cannot be read by the compiler: every check then happens when the call is made.

The SDK recognises an encrypted parameter only by its `internalType`. Without that field, an `externalEuint32` looks like any `bytes32`, which is why the ABI has to be the compiler's.

### In the contract: verify all the encrypted inputs of a call together

The one signature covers the hashes as an ordered list: every encrypted input of the call, in the order of the function's parameters. The contract has to verify that same list, in that order, in one call. A contract that verifies them one at a time, or in another order, reverts.

| The function takes               | Verify with                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| one encrypted value              | `FHE.asEuint32(a, signature)`                                                              |
| one array of encrypted values    | `FHE.asEuint32s(values, signature)`                                                        |
| two or more encrypted parameters | one `Impl.verifyBatchInputs(inputs, signature)`, with the inputs listed in parameter order |

```solidity
function add(externalEuint32 a, externalEuint32 b, bytes memory signature) external {
  // Reverts: each call checks a list of one, and the signature covers both.
  // euint32 x = FHE.asEuint32(a, signature);
  // euint32 y = FHE.asEuint32(b, signature);

  UnsignedEncryptedInput[] memory inputs = new UnsignedEncryptedInput[](2);
  inputs[0] = UnsignedEncryptedInput(uint256(externalEuint32.unwrap(a)), 0, Utils.EUINT32_TFHE);
  inputs[1] = UnsignedEncryptedInput(uint256(externalEuint32.unwrap(b)), 0, Utils.EUINT32_TFHE);
  bytes32[] memory verified = Impl.verifyBatchInputs(inputs, signature);
  euint32 x = euint32.wrap(verified[0]);
  euint32 y = euint32.wrap(verified[1]);
}
```

The same holds for `encryptInputs`: its signature covers the values in the order you passed them.

### When `encryptCallArgs` refuses the function: `encryptInputs`

`encryptInputs` is the lower level under `encryptCallArgs`, and not the usual way to call a contract. You choose the type of each value and place the results yourself. Use it when `encryptCallArgs` refuses the function, when you need the hashes themselves, or when you do not have the compiler's ABI.

```ts
import { Encryptable } from '@cofhe/sdk';

// send(externalEuint64 amount, address to, externalEuint64 fee, bytes signature) is one of the layouts
// `encryptCallArgs` refuses: `to` sits between the encrypted inputs.
// One hash per input, in order, then one signature for the whole batch.
const [amount, fee, signature] = await client
  .encryptInputs([Encryptable.uint64(100n), Encryptable.uint64(1n)])
  .setConsumingContract(contractAddress) // required here: the contract that calls FHE.asEuint*; the signature only works there
  .execute();

await walletClient.writeContract({
  address: contractAddress,
  abi,
  functionName: 'send',
  args: [amount, to, fee, signature],
});
```

`Encryptable` has one factory per supported type: `bool`, `uint8`, `uint16`, `uint32`, `uint64`, `uint128`, `address`. Uint values are `bigint` or integer strings.

## Decrypt for display

The plaintext is returned to this client only. Requires an ACP; `getOrCreateSelfACP` asks the wallet for one signature and reuses the ACP until it expires.

```ts
await client.acp.getOrCreateSelfACP();

const handle = await publicClient.readContract({ address: contractAddress, abi, functionName: 'storedValue' });
const value = await client.decryptForView(handle, 'uint32').execute(); // 42n
```

The type (`'uint32'`, or `FheTypes.Uint32`) must match the Solidity type of the handle (`euint32`). The result is a `bigint` for uints, a `boolean` for `bool`, a checksummed address `string` for `address`.

The contract must have granted the account access to the handle (`FHE.allowSender`, `FHE.allow`). Without it the call fails with `ACP_DENIED`.

## Decrypt to publish on chain

Returns the plaintext with a Threshold Network signature that a contract can verify.

```ts
const { ctHash, decryptedValue, signature } = await client.decryptForTx(handle).withoutACP().execute();
```

| Call before `.execute()` | Use when                                                 |
| ------------------------ | -------------------------------------------------------- |
| `.withoutACP()`          | The contract made the handle publicly decryptable        |
| `.withACP()`             | Access is restricted to the account; uses its active ACP |
| `.withACP(acp)`          | Decrypt with a specific ACP (or its hash)                |

## Builders

Each operation returns a builder. Set what it needs, then call `.execute()`; a builder that is not executed does nothing: `await client.decryptForView(handle, 'uint32')` resolves to the builder, not the value.

## Errors

SDK failures are `CofheError`s. Branch on `code` with `isCofheError`.

```ts
import { CofheErrorCode, isCofheError } from '@cofhe/sdk';

try {
  await client.decryptForView(handle, 'uint32').execute();
} catch (error) {
  if (isCofheError(error, CofheErrorCode.ACPNotFound)) {
    await client.acp.getOrCreateSelfACP();
  }
  throw error;
}
```

| Field          | Content                                                                          |
| -------------- | -------------------------------------------------------------------------------- |
| `code`         | Stable identifier, see below                                                     |
| `shortMessage` | One sentence. Use this for text shown to a user                                  |
| `message`      | `shortMessage`, then the cause, the hint and the repair guide. Use this for logs |
| `hint`         | How to fix it, addressed to the developer                                        |
| `context`      | The values involved (plain data)                                                 |
| `cause`        | The underlying error, when there is one                                          |
| `repairGuide`  | Path of this code's section in the guide shipped with the package                |

Use `isCofheError(error)` rather than `error instanceof CofheError`: it also recognises an error from a second copy of the SDK in the same bundle.

| Code                                              | Meaning                                                       | Fix                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `INVALID_CONFIG`                                  | Unknown, renamed or malformed config key                      | See `message`; `context.issues` lists each key                                                |
| `NOT_CONNECTED`                                   | No connection yet                                             | `await client.connect(publicClient, walletClient)`                                            |
| `ACCOUNT_UNINITIALIZED`, `CHAIN_ID_UNINITIALIZED` | Encrypt or decrypt ran before `connect` finished              | `await client.connect(publicClient, walletClient)` first                                      |
| `WALLET_CLIENT_ACCOUNT_MISSING`                   | Wallet client created without `account`                       | Pass `account` to `createWalletClient`                                                        |
| `UNSUPPORTED_CHAIN`                               | The chain is not in the config's `supportedChains`            | Add the chain from `@cofhe/sdk/chains` to the config                                          |
| `CONSUMING_CONTRACT_UNINITIALIZED`                | `encryptInputs` without a consuming contract                  | `.setConsumingContract(address)`                                                              |
| `INVALID_ARGUMENT`                                | A value the SDK cannot use, e.g. `300n` for a `uint8`         | See `hint`                                                                                    |
| `ACP_NOT_FOUND`                                   | No ACP for this account and chain                             | `await client.acp.getOrCreateSelfACP()`                                                       |
| `ACP_EXPIRED`                                     | The ACP is past its expiration                                | `await client.acp.getOrCreateSelfACP()` creates a new one                                     |
| `ACP_DENIED`                                      | No grant lets the ACP decrypt this handle (also: revoked ACP) | Grant access in the contract; right after the granting tx, `.setAccessDeniedRetryTimeout(ms)` |
| `NOT_PUBLICLY_ALLOWED`                            | `.withoutACP()` on a handle that is not public                | Use `.withACP()`                                                                              |
| `CT_NOT_FOUND`                                    | The network has no ciphertext for the handle                  | Check the handle and the chain                                                                |

Every code has a section with its causes and fixes in [`skills/cofhe-errors/SKILL.md`](./skills/cofhe-errors/SKILL.md). The file ships in the package, and each error names its section: `error.repairGuide` is `node_modules/@cofhe/sdk/skills/cofhe-errors/SKILL.md#acp_not_found`. It is also an agent skill: copy or link the `cofhe-errors` folder into your agent's skills directory to have it loaded when a `CofheError` appears.

## Local development

On the `hardhat` chain the SDK talks to mock contracts instead of the CoFHE network; the API is the same. `@cofhe/hardhat-plugin` deploys the mocks and provides `hre.cofhe.createClientWithBatteries(signer)`, a connected client with a self ACP. See [Quick Start](https://cofhesdk.fhenix.io/quick-start).

## More

- [Client and connection](https://cofhesdk.fhenix.io/sdk/client)
- [Encrypting inputs](https://cofhesdk.fhenix.io/sdk/encrypting-inputs)
- [Decrypt for view](https://cofhesdk.fhenix.io/sdk/decrypt-to-view) / [for a transaction](https://cofhesdk.fhenix.io/sdk/decrypt-to-tx)
- [ACPs: create, share, revoke](https://cofhesdk.fhenix.io/sdk/acp)

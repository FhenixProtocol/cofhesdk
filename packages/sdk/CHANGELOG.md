# @cofhe/sdk Changelog

## 1.1.0

### Minor Changes

- da28ffb: Changes `encryptInputs`, `decryptForView` and `decryptForTx` to depend only on the chain and account from `connect`, no longer on the connected public and wallet clients. Previously calling them before `connect` threw `NOT_CONNECTED`; now `execute()` rejects with `ACCOUNT_UNINITIALIZED` or `CHAIN_ID_UNINITIALIZED`.

  Deprecates `MISSING_PUBLIC_CLIENT` and `MISSING_WALLET_CLIENT`, which are never thrown now. Adds `MISSING_MOCKS_REQUEST_FN` to `CofheErrorCode`, which can break an exhaustive `switch` or `Record` over the codes at compile time.

- 142bfc9: Changes `connect` to reject a wallet client without an `account`, with `WALLET_CLIENT_ACCOUNT_MISSING`. Previously it connected using the wallet's first address, then creating, importing, sharing or revoking an ACP threw `Missing walletClient…` and `acp.getIncomingShares` threw a property access error.

  Deprecates `PUBLIC_WALLET_GET_ADDRESSES_FAILED`: `connect` no longer asks the wallet for its addresses, so it is never thrown.

- 6b902e7: Adds `setAccessDeniedRetryTimeout(timeoutMs)` to `decryptForView` and `decryptForTx`. With it, a decrypt sent right after the transaction that grants access keeps asking for up to `timeoutMs` while the network answers `ACPDenied` or `NotPubliclyAllowed`. Off by default (`0`). [Docs](https://cofhesdk.fhenix.io/reference/decryption-lifecycle)

  Changes `decryptForView` and `decryptForTx` to fail with `CtNotFound` on the first `404`. Previously they retried it for 10 seconds.

  Changes `decryptForView` and `decryptForTx` to take the result only from the response to the decrypt request. They no longer ask a status endpoint when a response has a `request_id` and no result; such a response now fails with `DecryptReturnedNull` or `SealOutputReturnedNull`. `onPoll` still runs before each retry.

  Deprecates `requestId` in the `onPoll` callback context: it is always an empty string.

  Deprecates `set404RetryTimeout`: the call is still accepted and has no effect. Remove it.

- bb176a3: Adds `.setAbortSignal(signal)` to `encryptInputs`, `decryptForView` and `decryptForTx`, to cancel an operation or give it a time limit. When the signal aborts, the request in flight and any wait between retries stop, and `execute()` rejects with the new `CofheErrorCode.RequestAborted` (`REQUEST_ABORTED`).

  - Time limit: pass `AbortSignal.timeout(ms)`. The error has `context.timedOut: true`.
  - Cancel: pass the signal of an `AbortController` and call `abort()`. The error has `context.timedOut: false`.
  - In a Web Worker, a key download or a proof that has started is not stopped: `execute()` rejects at once, and the worker finishes in the background and keeps the keys for the next encryption.
  - `CofheErrorCode` has a new member, so an exhaustive `switch` or `Record<CofheErrorCode, …>` over it needs a new case to compile.

  Changes `decryptForView(handle, utype)` to reject, with `INVALID_UTYPE`, a `utype` of another kind (bool, address or number) than the value the handle holds. Previously the number was converted without an error. For a `euint64` handle holding `1000`:

  - Read as `'bool'`, it returned `true`, as it did for any value above zero.
  - Read as `'address'`, it returned `0x00000000000000000000000000000000000003e8`, the number written as an address.

  A `utype` of another uint width, such as `'uint32'` for a `euint64`, is still accepted and returns the same number.

  Changes `decryptForView` to reject, with `INVALID_ARGUMENT`, a handle of `0`, which is what an encrypted variable reads as before the contract first sets it. Previously `decryptForView(0n, 'uint64')` was sent to the network.

  Corrects `encryptInputs(...).execute()` to fail with `ZK_VERIFY_FAILED` when the verifier's answer does not match the inputs that were sent. The answer must hold a signature and one ciphertext per input, each with a non-zero 256-bit hash and of the same type as its input. Previously a wrong answer would have been returned without an error, and the transaction that used it would have reverted on chain. For `encryptInputs([Encryptable.uint64(5n), Encryptable.bool(true)])`:

  - An answer with one ciphertext would have returned `[hash, proof]`, with the proof where the second hash should be.
  - An answer in the other order would have returned the bool's hash first, where the `uint64` hash should be.

  Changes `encryptInputs` to send the proof again when the verifier's answer breaks off before its body arrives, whatever its HTTP status. If every attempt ends that way, the `ZK_VERIFY_FAILED` error has the `httpStatus` of the last one. Previously such an answer with a status of `400` failed at once, with no `httpStatus`.

  Corrects `decryptForView` to fail with `SEAL_OUTPUT_RETURNED_NULL` when the sealed result in the network's answer is not byte arrays. Previously such an answer was handed to unsealing as it came.

  Corrects `encryptInputs` to say which HTTP status it got when the download of the FHE key or the CRS fails: the error now reads `CoFHE answered HTTP 503`. Previously the same `503` was reported as a key that is "missing or not a string".

  Changes `encryptInputs` so that two encryptions that start together share one download of the FHE key and the CRS, unless one of them has an abort signal. Previously each downloaded its own copy.

  Changes `encryptInputs`, `decryptForView`, `decryptForTx` and `verifyDecryptResult` to reject, with `INVALID_ARGUMENT`, a handle that is not a 256-bit unsigned integer. Previously `'abc'` failed with a `SyntaxError`.

  Changes `client.acp.removeACP` and `client.acp.removeActiveACP` to return `void`, as their type has always said. Previously they returned a promise.

- 31aa47f: **Breaking:** Removes nineteen names from `@cofhe/sdk` that were plumbing between the SDK's own entry points and had no use in an app: `CofheClientParams`, `CofheInternalConfig`, `getCofheConfigItem`, `CofheErrorParams`, `ProvingWorker`, `ZkBuilderAndCrsGenerator`, `KeysTarget`, `FheKeyDeserializer`, `TfheInitializer`, `KeysStorageStatus`, `createKeysStore`, `KeysStore`, `KeysStorage`, `fheTypeToString`, `EncryptedNumber`, `FheAllUTypes`, `FheUintUTypes`, `TFHE_RS_ZK_MAX_BITS` and `TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT`. Read a config value with `config[key]` in place of `getCofheConfigItem(config, key)`. The client fetches and stores the FHE keys by itself; for storage of your own, pass an object with `getItem`, `setItem` and `removeItem` as `fheKeyStorage` in the config.

  Changes `CONNECT_STORE_DEFAULTS`, `assertNoRenamedConfigKeys`, `COFHE_ADDRESS_BOOK_ADDRESS`, `TASK_MANAGER_ID`, the six `MOCKS_*` constants, `Primitive` and `LiteralToPrimitive` to `@internal`: they stay exported for the other `@cofhe/*` packages, but are not a supported API.

- bc7a5ca: Corrects `client.acp` to create ACPs that expire `defaultACPExpiration` seconds after the latest block, and to check stored and imported ACPs for expiry against that block. Previously the option was ignored (every ACP lasted 7 days by the local clock), and after a Hardhat `time.increase` the client kept reusing an expired ACP, so decrypts failed as expired.

  Adds an optional `nowSec` argument to `ValidationUtils.isExpired`, `isSignedAndNotExpired` and `isValid`, and to their `ACPUtils` counterparts. The `defaultACPExpiration` default changes from 30 to 7 days, the lifetime ACPs already had, and a value that is not a positive whole number of seconds is now rejected.

- df1b2ee: Removes `createCofheClientBase` and `createCofheConfigBase` from the exports of `@cofhe/sdk`. They were internal building blocks and were never documented. Use `createCofheClient` and `createCofheConfig` from `@cofhe/sdk/node` or `@cofhe/sdk/web`, which take the same config.
- 044a677: **@cofhe/sdk**

  Adds a repair guide for every `CofheErrorCode`, shipped in the package as `skills/cofhe-errors/SKILL.md`, with the causes and fixes of each code. Each error names its section in the new `CofheError.repairGuide` and at the end of `message`.

  - `CofheError.repairGuide`: `node_modules/@cofhe/sdk/skills/cofhe-errors/SKILL.md#acp_not_found`
  - `CofheError.shortMessage`: the message without the cause, the hint and the guide
  - `isCofheError(error, code)`: also true for a `CofheError` created by a second copy of the SDK in the same app, where `instanceof CofheError` is `false`
  - `CofheErrorCode.InvalidArgument` and `CofheErrorCode.InvalidConfig`, which can break an exhaustive `switch` or `Record<CofheErrorCode, …>`

  Changes `CofheError.message` to end with the hint and the repair guide (`… | Hint: … | Guide: …`), so a log or test output that prints only the message shows the fix. Use `shortMessage` for text shown to users, and where code compared `message` to an exact string.

  Changes invalid arguments and configs to throw a `CofheError` with a `hint`. An invalid config has code `INVALID_CONFIG`; a value that does not fit its type, and a misused decrypt builder (previously `INTERNAL_ERROR`), have code `INVALID_ARGUMENT`.

  Corrects `CofheError.serialize()` and `toString()` to leave out viem clients found in `context`, and to not throw on a circular `context`. Previously a `NOT_CONNECTED` error could write the RPC URL of the connected client, API key included, into logs.

  **@cofhe/react**

  Changes the error text of toasts and the `onError` of `useCofheRemoveACP` and `useCofheSelectACP` to use `CofheError.shortMessage`, so it does not include the developer hint now carried by `message`.

- c653235: Adds `isCofheEnabled(publicClient, chainId?)` to `@cofhe/sdk`: it reads `TaskManager.isEnabled()` on the chain's Task Manager. `useCofheEnabled` in `@cofhe/react/internal` is now a thin wrapper around it, and returns a plain query result.
- 0c947a4: Adds FHE type names to `decryptForView`: `client.decryptForView(handle, 'uint64')` works as well as `FheTypes.Uint64`. An unknown name throws `INVALID_ARGUMENT` listing the supported names.

  Changes `createCofheClient` from `@cofhe/sdk/node` to return `CofheClient<TConfig>`, typed by the config passed in, as the `@cofhe/sdk/web` one does.

  Adds a package README with the entrypoints, the encrypt and decrypt flows and the error codes, and documents each client method with an example and the errors it throws.

- 83c5be7: **Breaking:** Removes `areWorkersAvailable` from `@cofhe/sdk/web`. For your own check use `typeof Worker !== 'undefined'`.

  **Breaking:** Renames `createSsrStorage` to `createNoOpStorage` and marks it `@internal`, together with `hasDOM`. Both stay exported for `@cofhe/react` but are not a supported API. `createCofheConfig` already picks the no-op storage when there is no DOM; for your own check use `typeof window !== 'undefined'`.

- 1884ab2: Changes `encryptInputs` in the browser so that the Web Worker does all the heavy work: it starts TFHE, fetches, validates and stores the FHE key and the CRS, and proves. The page's thread no longer starts TFHE or handles the keys, so the first encrypt of a page no longer freezes it either.

  - On the worker path the keys are kept in the worker's own IndexedDB store, per origin. `fheKeyStorage` now only applies when the page's thread proves (Web Workers off, or after a worker failure).
  - A worker failure in any step, not only in proving, falls back to the page's thread, which reuses the keys the worker stored.
  - `onStep` now reports the fallback's steps too: after a worker failure, `InitTfhe`, `FetchKeys`, `Pack` and `Prove` start again on the page's thread, and each of those events carries `workerFailedError`. The failed worker step has no end event.
  - Every event of those four steps carries `inWorker`. `EncryptStepCallbackContext` documents each field; `packedInWorker` and `usedWorker` are deprecated in favour of `inWorker` and keep their values.
  - Removes the internal test helper `createCofheClientWithCustomWorker` and the worker message types `ZkProveWorkerFunction`, `ZkProveWorkerRequest` and `ZkProveWorkerResponse`. An app that supplied its own worker through that helper should use `createCofheClient`, whose built-in worker now covers it.
  - Removes `fetchKeys` from `@cofhe/sdk/core`. It was undocumented and nothing in the SDK used the export; `encryptInputs` fetches the keys by itself.
  - On the page's thread, a chain without a CoFHE URL now fails the `FetchKeys` step with `MissingConfig` (it was wrapped as `FetchKeysFailed`), the same as on the worker path.
  - Changes the parameters of the internal `createCofheClientBase`: the platform's proving parts are now passed grouped, as `proving: { mainThread, worker }`, instead of as a flat list. Apps use `createCofheClient` and are not affected.

### Patch Changes

- 90621f0: Corrects `Encryptable` string inputs to reject empty or whitespace-only values. Previously `Encryptable.uint64('')` was encrypted as `0`.
- 2ea3a8b: Adds `httpStatus` to `CofheError` when the error comes from a verifier or threshold network response. Previously the status was dropped: a batch the verifier rejected with 400 surfaced only as `ZK_VERIFY_FAILED` with the response text in the message.
- 800cdb3: Corrects `decryptForView` and `decryptForTx` to throw `CofheErrorCode.ChainIdMismatch` when the builder's `chainId` is set and differs from the chain the ACP was signed for, before anything is sent to the threshold network. Previously the ACP's chain silently won and the request failed later, or against the wrong chain. Adds `ChainIdMismatch` to the `CofheErrorCode` enum, so an exhaustive `switch` or `Record<CofheErrorCode, …>` over it needs a new case.
- d7883a8: Changes `decryptForView` and `decryptForTx` to wait a random time between retries while the result is not ready (0.5–1 s at first, then 1–2 s), and `onPoll` to report each wait in `intervalMs`. Previously every retry waited exactly 1 s and `intervalMs` was always `1000`.
- 06348ba: Corrects `encryptInputs` to encrypt in the security zone given to `Encryptable` (e.g. `Encryptable.uint32(5n, 1)`) and to throw `ZkPackFailed` for inputs from different zones. Previously the input's zone was ignored and the value was encrypted in zone 0.
- 2018d8b: Changes `encryptInputs` to leave the page responsive while a Web Worker makes the proof. Previously every encrypt froze the main thread for a few hundred milliseconds before the worker started, enough to stall an animation. The `Pack` step is still reported; with a worker its end event has `packedInWorker: true`.
- dddb2ad: Corrects `Ethers5Adapter` and `Ethers6Adapter` to sign messages and typed data through the supplied signer when it does not expose a private key. Previously these signature requests failed on read-only RPC endpoints; transaction submission still requires provider-side account support.
- ed2841a: Changes `encryptInputs` to keep working when the key storage fails to read or write: the default web storage falls back from the shared `iframe-shared-storage` hub to the page's own IndexedDB, and any storage that still fails is given up for the session with the keys kept in memory, with one warning each time. Previously a storage that could not be read made every `encryptInputs` call throw `REHYDRATE_KEYS_STORE_FAILED`, and a write that failed surfaced as an unhandled promise rejection.

  Adds `createWebStorage` and `createIndexedDbStorage` to `@cofhe/sdk/web`: the default `fheKeyStorage` and its same-origin fallback. `createWebStorage({ onFallback })` reports the switch to the fallback (which call failed, and the error), so an app can count sessions that lost the shared storage; the result is passed as `fheKeyStorage` in `createCofheConfig`.

- 6b27a69: **@cofhe/mock-contracts**

  Changes `MockThresholdNetwork.querySealOutput` to take `(ctHash, acp)`, without the second argument it never read, and marks `MockThresholdNetwork` as internal to the SDK and plugins. Removes `MockThresholdNetwork.queryDecrypt`, which nothing called. Upgrade all `@cofhe/*` packages together and restart any local node with mocks deployed: an older SDK fails against the new mock with "function selector was not recognized".

  **@cofhe/sdk**

  Changes `decryptForView` on the mocks chain to call `querySealOutput(ctHash, acp)`. Needs `@cofhe/mock-contracts` of the same version.

  **@cofhe/foundry-plugin**

  Changes `CofheClient.decryptForView` to call `querySealOutput(ctHash, acp)`. Needs `@cofhe/mock-contracts` of the same version.

- a430437: Corrects `encryptInputs` on a mocks chain to register the encrypted inputs through the connected node when no zk verifier wallet client is configured. Previously it always sent to `127.0.0.1:8545`, so a node on another port or host failed with `ZkMocksInsertCtHashesFailed`.
- 43d84b9: Corrects `createSelf` and `createSharing` to reject an `issuer` that is not the connected account. Previously the ACP was signed by the connected account anyway and, for `createSelf`, replaced the active ACP, so the next decrypt reverted with `PermissionInvalid_IssuerSignature`.
- e7c9ad8: Corrects `createCofheConfig` to keep the `fheKeyStorage` object it was given. Previously it copied the three methods onto a new object, so a storage written as a class lost `this` and every `encryptInputs` call failed with `REHYDRATE_KEYS_STORE_FAILED`.
- ddd7026: Corrects `createCofheConfig` to reject unknown keys inside `mocks` and `acp`, as it already does at the top level. Previously they were dropped without an error, so a config still using the pre-0.3 `mocks.sealOutputDelay` (now `decryptDelay`) silently ran with a `decryptDelay` of 0.
- 81acc28: Marks `setCofheDebugInterceptors`, `getCofheDebugInterceptors` and `cofheFetch` as internal. They stay exported for internal use but are undocumented, unsupported and may change in any release.
- d0ddf1c: Corrects `encryptInputs` to reject an empty list with `ZkPackFailed`, on Hardhat as on a live network. Previously `encryptInputs([])` returned a lone signature on Hardhat, while a live network built and sent the proof and the verifier answered with HTTP 400.
- bbd9b03: Importing a share (`importShared`, `importFromChain`, `ACPUtils.importSharedAndSign`) now fails before signing when the connected account is not the share's recipient, or when the share has already expired. Such a share can never pass the ACL, and importing it used to replace the active ACP by default.
- 3db24cd: Adds or rewrites the JSDoc of the public exports of `@cofhe/sdk`: the client and config types, `Encryptable` and its types, the `External*Hash` types, the builders, the decrypt types and the error code enum. Each one says what the export is and when to use it, and shows in the editor on hover. No behaviour changes.
- 94229d7: Adds a JSDoc to every export of `@cofhe/sdk/adapters`, `@cofhe/sdk/chains`, `@cofhe/sdk/node` and `@cofhe/sdk/web`. Each one says what the export is and when to use it, and shows in the editor on hover. No behaviour changes.
- 4418149: `decryptForView` and `decryptForTx` on the mocks now fail with the same error codes as the threshold network: a rejected ACP throws `ACPDenied`, `ACPExpired` or `ACPInvalid`, and `decryptForTx().withoutACP()` on a value that is not public throws `NotPubliclyAllowed`, each with its `apiErrorCode`. Previously every mock rejection was a generic `SealOutputFailed` or `DecryptFailed`.
- b70a067: Corrects `acp.revokeACP` and `acp.revokeAllACPs` to work with a wallet client that has no `chain`, as `acp.shareOnChain` already does. Previously they threw `No chain was provided to the request` with the client `hre.cofhe.createClientWithBatteries()` builds.
- f8c6219: `encryptInputs(...).execute()` in `@cofhe/sdk/web` now starts a new proving worker when the previous one failed to start. Previously one failed start (for example the worker script failing to load) was kept for the rest of the session, so every later proof silently ran on the main thread.
- 9803544: Corrects `terminateWorker` to reject a proof request that is still waiting for the worker to start. Previously that request hung for 5 seconds and then failed with a start timeout.
- 8fb65ec: Corrects `verifyDecryptResult` to return `false` for signatures that the on-chain `TaskManager` would reject: anything other than 65 bytes with `v` of 27 or 28 and a low `s` value. Previously a re-encoded but genuine signature verified off-chain and reverted on-chain with `InvalidSignature`.
- 2aae75c: Corrects `encryptInputs` to send the proof again, up to three times within 30 s, when the verifier has a temporary failure (any 5xx except 500, or a network error). Previously one such failure threw `ZK_VERIFY_FAILED` and the proof was lost; remove any retry you wrap around `encryptInputs`.

## 1.0.1

### Patch Changes

- fcc819c: **Breaking:** `encryptInputs(...).execute()` now binds the consuming contract into the ZK proof itself, and the CoFHE verifier requires it. Upgrade to 1.0.1: 1.0.0 is deprecated because of an issue in ZK verification, and once the verifier is updated a proof from 1.0.0 fails with `ZK_VERIFY_FAILED`. No code change is needed beyond the upgrade; `setConsumingContract(...)` was already required.

  `execute()` now throws `CofheError` with code `CONSUMING_CONTRACT_INVALID` when `setConsumingContract(...)` was given something that is not an address, before TFHE is initialised or any proving starts. The check is byte-level, 20 bytes of hex in any case, and does not validate the EIP-55 checksum, so every address 1.0.0 accepted still passes. Previously the bad address reached the verifier and failed there, after the proof was generated. `CofheErrorCode` gains `ConsumingContractInvalid`; an exhaustive `switch` over the enum needs the new arm.

## 1.0.0

### Major Changes

- d711ce2: 1.0.0, the first stable release. Breaking changes since 0.8, detailed in their own entries below:

  - The on-chain share registry has a new layout (`share(acp, metadata)`, header-only `sharesFor` / `getShare`), and shared ACPs no longer carry a `name`.
  - The mocks need Solidity 0.8.25 or later and `@openzeppelin/contracts-upgradeable`.
  - `CofheProvider` takes either `config` or `cofheClient`, not both.

### Minor Changes

- 6dcfb7d: ACPs sharing SNAPSHOTs (ctHashes rather than live data) can use the new on-chain ACP Sharing Registry `metadata` field to cite the origin of the snapshotted data (contract address + view-function / event), and the recipient can verify it on-chain. [Docs](https://cofhesdk.fhenix.io/sdk/acp#labelling-a-snapshot-share)

  **@cofhe/sdk**

  - `createSharing({ labels })`, `shareOnChain(acp, { labels | metadata })`; labels travel in `export()` / `importShared` as `SharedACP.metadata`.
  - New `client.acp.verifyShareLabels`, `client.acp.getShareFromChain`, and `describeShareMetadata`. `IncomingShare` gains `metadata` and `appKey`.
  - New `acp.app` config option: shares are tagged with the app's key and `getIncomingShares` lists only that app's shares ([docs](https://cofhesdk.fhenix.io/sdk/acp#mark-shares-for-your-app)).
  - `@cofhe/sdk/acps` exports the metadata codec, label builders (`viewFunctionLabel`, `eventLogLabel`, `UNLABELLED`), verifiers, registry readers, `shareAppKey` and `ERC7984_ABI`.

  **@cofhe/react**

  - New `useCofheShareLabels`. `useCofheShareOnChain` accepts `{ acp, labels | metadata }`.
  - The inbox shows each share's labels and their verification. [Docs](https://cofhesdk.fhenix.io/react/acp#share-labels)

  **Mocks and plugins**

  - `ACPShareRegistry`, `ACPTimestampRevoker` and `Permissioned` are copied verbatim from a pinned cofhe-contracts commit (`pnpm update:cofhe-contracts <commit>`). The share registry is deployed behind `MockERC1967Proxy`.
  - Mocks now need Solidity ≥0.8.25 and `@openzeppelin/contracts-upgradeable` (new Hardhat plugin peer dependency; Foundry users add its remapping).

### Patch Changes

- d711ce2: The mocks now behave like the real TaskManager and TFHE-rs in more places. Tests that relied on the old mock behaviour may start failing, as they would on a real network.

  - `FHE.asE*` (trivial encrypt) reverts with `InvalidInputForFunction` when the value does not fit the type (e.g. `FHE.asEuint8(256)`), and with `InvalidSecurityZone` for an out of range zone, instead of storing the value masked.
  - `encryptInputs` against the mocks rejects out-of-range values with the same error as the production path, instead of passing them on to be masked (e.g. `Encryptable.uint8(256n)` became `0`).
  - `FHE.not` on encrypted integers is a bitwise NOT (`not(euint8(2))` is 253, not 0), and `FHE.rol` / `FHE.ror` rotate within the type's width, with the amount taken modulo the width, instead of shifting.
  - `FHE.rem(x, 0)` returns `x` instead of reverting.
  - `FHE.random*` handles carry their type and security zone and can be allowed and computed on.
  - `MockTaskManager.isPubliclyAllowed` returns whether a handle was made public with `FHE.allowGlobal` / `FHE.allowPublic`, instead of reverting with `NotImplemented`.
  - Handles in a negative security zone go through the ACL like any other handle. Previously any contract could use them and `FHE.allow*` did nothing.
  - `publishDecryptResultBatch` emits `DecryptionResult` with the caller as `requestor`, and the batch decrypt result functions revert with `LengthMismatch` when the arrays differ in length.
  - `setSecurityZones` rejects an inverted range (`min > max`) with `InvalidSecurityZone`.

- 5a192ee: Node storage now creates ~/.cofhesdk with mode 0700 and files with 0600, and tightens permissions on existing ones.
- 757e448: Use the latest chain block timestamp for injected ACP revoker data while preserving explicit revoker configuration precedence.
- 73d5297: `seal` and `unsealWithPrivateKey` now throw when the sealing key contains non-hex characters. Previously a 64-character key with invalid characters passed the length check and those characters decoded to zero bytes, so `seal` silently encrypted to the wrong key (an entirely invalid key became the all-zero key, which offers no confidentiality), and `unsealWithPrivateKey` failed later with `Failed to decrypt message`.
- 8fad647: `unsealWithPrivateKey` throws a `CofheError` with code `SealOutputFailed` when a decrypt response can't be unsealed, instead of a plain `Error`. `useCofheDecrypt` no longer retries these failures.
- a4fcea7: `verifyDecryptResult` now returns `false` when the chain's TaskManager has no `decryptResultSigner` set (zero address). It used to return `true` for any signature in that case. The on-chain `verifyDecryptResult` still skips the check when no signer is set.

## 0.8.0

### Minor Changes

- 0fe40c3: Add the `ethereum` (chain id 1) and `arbitrum` (Arbitrum One, chain id 42161) mainnet chains to `@cofhe/sdk/chains`, both with `environment: 'MAINNET'`. They are included in `chains`, `getChainById` and `getChainByName`.
- 6f7a4c5: Resolve the Task Manager through the `CoFHEAddressBook` (`@fhenixprotocol/cofhe-contracts@1.0.0`). **Breaking:** `TASK_MANAGER_ADDRESS` is removed from `@cofhe/sdk`. Use `getTaskManagerAddress(publicClient)`, which reads `getTm(TASK_MANAGER_ID)` from the book at `COFHE_ADDRESS_BOOK_ADDRESS` (both exported) and caches the result per chain. If the chain has no book, or the id is unset, it throws `TASK_MANAGER_UNRESOLVED`. `verifyDecryptResult`, the ACL/ACP lookups and `useCofheEnabled` / `useCofheReadDecryptionResults` now resolve the Task Manager this way. `@cofhe/react` adds `useCofheTaskManagerAddress()`.

  Mocks: a new `MockCoFHEAddressBook` is deployed at FHE.sol's `COFHE_ADDRESS_BOOK`, and `MockTaskManager` moves to `MOCKS_TASK_MANAGER_ADDRESS` (`0x…5000`) and is registered in the book. `MockACL` now stores its Task Manager (`setTaskManager` / `getTaskManagerAddress`) instead of reading a constant, so its `TASK_MANAGER_ADDRESS_()` getter is gone. All three plugins deploy and wire the book. Hardhat 2 exposes `hre.cofhe.mocks.getMockCoFHEAddressBook()`, Hardhat 3 exposes `conn.cofhe.mocks.MockCoFHEAddressBook`, and Foundry exposes `CofheTest.mockAddressBook`. Contracts must be built against `@fhenixprotocol/cofhe-contracts@1.0.0` or later (the hardhat plugin's peer range is now `>=1.0.0`). Each FHE op now makes one extra `getTm` call on the book, as it does on real networks, so expect slightly higher gas numbers.

- 552d118: The CRS is now cached per security zone. It was fetched per zone but cached under the chain id alone, so after encrypting on zone 0, encrypting on zone 1 reused zone 0's CRS and produced a proof the ZK verifier rejects.

  **Breaking (`KeysStorage`):** `crs` is now keyed by chain and zone, like `fhe`. `getCrs(chainId, securityZone = 0)` takes the zone, and `setCrs(chainId, securityZone, crs)` matches `setFheKey`'s argument order. A CRS persisted in the old per-chain shape is dropped on rehydrate and refetched.

### Patch Changes

- 17ff23e: Scoped decryption with shared ACPs.

  **@cofhe/sdk**

  - `client.acp.importShared` and `client.acp.importFromChain` take an `activate` option (default `true`). With `activate: false` the imported ACP is stored without becoming the active ACP, so decrypts that use the active ACP are unaffected; use the imported ACP explicitly, e.g. `.withACP(acp)`. `importShared`'s second argument is now `{ activate?, publicClient?, walletClient? }`; passing `{ publicClient, walletClient }` works as before.
  - New `client.acp.checkAccess(acp, handle?)` (and `ACPUtils.checkAccessOnChain`) returns an ACP on-chain status instead of reverting: `valid`, `expired`, `revoked` or an invalid signature, and with a handle `allowed`, `out-of-scope` or `issuer-not-allowed`. New exported type: `ACPAccessStatus`. ACL reverts are now recognized when the public client comes from another copy of viem than the SDK, which also fixes `checkValidityOnChain` throwing a generic error in that setup. ACL reverts reported only as text (`custom error 0x…`, e.g. by a transport that drops the error data) are decoded too. For the issuer copy of a share (type `sharing`, no recipient signature yet) the handle-less check reports expiry and revocation instead of failing on the missing signature.
  - `@cofhe/sdk/acps` exports the on-chain sharing pieces: `ACP_SHARE_REGISTRY_ABI`, `ACP_REVOKER_ABI`, `ACP_SHARE_TUPLE_ABI`, `toChainShare`, `computeShareId`, `shareIdOfChainShare`, `getAclAddress`, `getAclServedAddresses` and `clearAclServedAddresses`, so an app can send registry and revoker writes through its own transaction path and still agree with the registry on share ids.

  **@cofhe/react**

  - Decrypt with a chosen ACP in part of the tree without changing the active ACP. New `<CofheACPScope acp={acp | hash}>` and `useCofheACPScope()`; `useCofheReadContractAndDecrypt`, `useCofheReadContract`, `useCofheReadContracts` and `useCofheTokenDecryptedBalance` take an `acp` option that wins over the scope. Inside a scope `useCofheTokenDecryptedBalance` reads the ACP issuer balance unless given an account, and an invalid or unknown scoped ACP disables the reads (`disabledDueToMissingValidACP`) instead of falling back to the active ACP. The decrypt cache key gains a fifth segment, the hash of the ACP that decrypts (the chosen one, else the active one), so a value decrypted with one ACP never answers for another. New exported types: `CofheACPInput`, `CofheACPScopeValue`.
  - `<CofheACPScope>` and the per-hook `acp` option check the chosen ACP on chain (`client.acp.checkAccess`) when mounted, every minute and on window focus, so a revoked share turns the scope off and drops its decrypted values while the view is open. `useCofheACPScope()` gains `status` (`checking`, `valid`, `expired`, `revoked`, `invalid`, `unverified`); the scope decrypts only while it is `valid`. For a SNAPSHOT (handle-scope) ACP, `useCofheReadContractAndDecrypt` and `useCofheTokenDecryptedBalance` report `isOutOfScope` for a value the share does not list and never send it for decryption. New exported type: `CofheACPStatus`.
  - Plaintext decrypted with a shared (non-self) ACP is kept in memory only: it is no longer written to the persisted query cache. Decrypts are cached under the ACP that made them and dropped when that ACP leaves the ACP store (e.g. `removeACP`) or when a non-self ACP expires while in use, so a revoked or expired share does not keep serving its values from cache.
  - The sharing hooks are exported: `useCofheIncomingShares` (registry inbox, polled; shares already imported by the connected account are left out), `useCofheShareOnChain`, `useCofheImportShared({ activate })` (exported JSON or an `IncomingShare`), `useCofheRemoveShare`, `useCofheRevokeACP` and `useCofheACPStatus` (an ACP on-chain status, re-read after a revoke mines). The write hooks resolve once mined. The package-internal names (`useIncomingShares`, `useShareOnChain`, `useImportFromChain`, `useRemoveShare`) stay as deprecated aliases.
  - New `useCofheACPs({ chainId?, type? })`: the connected account stored ACPs on a chain (the connected chain by default), optionally narrowed to one type, e.g. `useCofheACPs({ type: 'recipient' })` for received shares. `useCofheAllACPs` is deprecated: it returned only the connected account ACPs on the connected chain, not all ACPs, and is now an alias of `useCofheACPs()`.
  - `useCofheDecrypt` is exported: decrypt a ciphertext handle directly (no contract read), with the same `acp` option and scope behaviour as `useCofheReadContractAndDecrypt`.

- 22eebcc: The Node in-memory storage fallback (used when the filesystem key cache is not writable) no longer JSON-encodes values a second time. Previously cached FHE keys and CRS read back from the fallback as strings instead of objects, so they were effectively lost and refetched.
- 42fccae: Add `tfheThreads` config option (`'auto'` | number | `false`, default `'auto'`) to multi-thread ZK proof generation on cross-origin-isolated web pages, and export the `TfheThreadsSetting` and `TfheInitializer` types.

## 0.7.1

## 0.7.0

### Minor Changes

- fb87d91: **ACP-era chains only.** The SDK signs and sends ACP (Permit V3) exclusively. Chains whose ACL still serves the pre-upgrade V2 `Permission` protocol are rejected with a clear error at permit-signing time (the ACL's `eip712Domain` version is probed and must be `"2"`). Decryption request bodies carry the ACP object under the `acp` key, and backend error handling recognizes the `acp_*` codes exclusively — seven map 1:1 onto the former `permit_*` codes, while revocation now surfaces as `acp_denied` (see the [0.7.0 migration guide](https://cofhesdk.fhenix.io/migrating-to-0-7-0) for the full table).
- fb87d91: **Breaking: Permit (V2) → ACP (Access Control Permission).** Permits become scoped, revocable ACPs; old names are removed rather than deprecated. Highlights (full list in the [0.7.0 migration guide](https://cofhesdk.fhenix.io/migrating-to-0-7-0)):

  - `Permit`/`Permission`/`PermitUtils`/`client.permits` → `ACP`/`ACPPublic`/`ACPUtils`/`client.acp`; `getPermission()` → `getPublic()`
  - `ACPPrivate` & `ACPPublic` are top-level types, `ACP` is the union; the sealing keypair is flattened to `sealingPrivateKey`/`sealingKey` (the `SealingKey` class is removed)
  - New scope fields (`scope`, `contracts`, `handles: bytes32[]`) and revocation fields renamed `validatorId`/`validatorContract` → `revokerData`/`revokerContract`; default revoker `ACPTimestampRevoker` with `revokeACP`/`revokeAllACPs`/`isACPRevoked` on the client
  - EIP-712 domain bumped to `("ACL", "2")` with new `ACPIssuerSelf`/`ACPIssuerShared`/`ACPRecipient` types — previously signed permits no longer verify; the permit store migrates by wiping retired-format permits
  - `ACPUtils.export()` produces a fixed `SharedACP` shape and only accepts signed sharing ACPs

- fb87d91: **On-chain ACP sharing.** New `ACPShareRegistry` contract (deployed with the mocks) lets an issuer post a sharing ACP on-chain for its recipient to discover and import — replacing the JSON copy-paste hand-off.

  - `client.acp.shareOnChain(acp)` posts a signed sharing ACP (issuer-only, same guards as `export()`); `cancelShare(shareId)` retracts it
  - `client.acp.getIncomingShares()` lists importable shares addressed to the connected account (unexpired, not revoked — the registry checks the share's own revoker)
  - `client.acp.importFromChain(share)` imports like the JSON flow (recipient sealing key + signature); `dismissShare(shareId)` cleans up the entry
  - config: `acp.sharingRegistry: Record<chainId, address>`
  - registry exposes `isShareValid(shareId)` as an on-chain verification hook for contracts

- fb87d91: Migrate `cofheClient.encryptInputs` from one-signature-per-ciphertext to the new batch verification scheme (one signature per batch, per `FhenixProtocol/cofhe-contracts#78`).

  **Breaking:** `EncryptInputsBuilder.execute()` now always returns `[...hashes, signature]` (`HashPlusProofResult<T>`) instead of an array of per-item `EncryptedItemInput` structs. `EncryptedItemInput` and its per-type aliases (`EncryptedBoolInput`, `EncryptedUint8Input`, etc.) are removed, along with `EncryptInputsBuilder.asHashPlusProof()` (no longer needed - it's the only shape now). `@cofhe/abi`'s `extractEncryptableValues`/`insertEncryptedValues` now detect `external*` ABI types instead of `struct InEuintXX`, with a new calling convention: any function with encrypted inputs must end with a plain `bytes` parameter to receive the shared batch signature. `@cofhe/foundry-plugin`'s `CofheClient.createIn*` helpers are renamed to `createExternal*` (`createInEuint32` → `createExternalEuint32`, etc.) and now return an `external*` handle plus a batch signature rather than an `InEuintXX` struct; the `createIn*_asHashPlusProof` variants are removed as redundant. See the [0.7.0 migration guide](https://cofhesdk.fhenix.io/migrating-to-0-7-0) for the full list of changes and what contract authors need to update.

- fb87d91: Bind encrypted inputs to a consuming contract (`FhenixProtocol/cofhe-contracts#77`). The verifier-signed digest now includes the contract that will consume the ciphertext, closing a replay path where a signed input packet observed on-chain could be reused against a different contract than the one it was signed for.

  **Breaking:** `EncryptInputsBuilder.setConsumingContract(address)` must be called before `.execute()` - it throws `ConsumingContractUninitialized` otherwise. `@cofhe/mock-contracts`'s `MockTaskManager` signature digest changed to include the consuming contract (external ABI unchanged). `@cofhe/foundry-plugin`'s `CofheClient.createExternal*`/`createEuint32sBatch` helpers now take a required `address consumingContract` as their last parameter (no global setter). `@cofhe/react`'s `useCofheEncryptAndWriteContract` defaults `consumingContract` to the write's target address automatically; `useCofheEncrypt` accepts it as an explicit option. See the [0.7.0 migration guide](https://cofhesdk.fhenix.io/migrating-to-0-7-0) for full details.

- fb87d91: **Permit is now ACP everywhere.** All Permit-named API surface is renamed to ACP to avoid confusion with classic DeFi permits: types (`SelfACP`, `SharingACP`, `RecipientACP`, ...), client methods (`getOrCreateSelfACP`, `withACP`, ...), react hooks and components (`useCofheACPs`, `ACPCard`, ...), error codes (`ACP_DENIED`, ...), the `@cofhe/sdk/permits` entrypoint (now `@cofhe/sdk/acps`), and all documentation. English prose words (permitted/permitting) and protocol contract interfaces are unchanged. The persisted store key also changed; previously stored ACPs are not migrated and are transparently re-created on next use.

### Patch Changes

- d4d662f: fix(sdk): don't activate delegated (sharing) permits on creation

  `createPermitWithSign` always stored the newly created permit as the issuer's active permit, so creating a delegated/sharing permit hijacked the issuer's own active permit. A delegated permit is for the recipient and must not change the issuer's active permit.

  `createSharing` now defaults to store-only; `getOrCreateSharingACP` (which genuinely wants an active sharing ACP) opts in via `activate: true`. Self ACPs are unchanged.

- f01cac7: Decrypt/sealoutput failures now map the threshold network's stable `error` codes to dedicated `CofheErrorCode` values (e.g. `ACPDenied`, `CtNotFound`, `UnsupportedType`) instead of a generic `DecryptFailed`/`SealOutputFailed`, and `CofheError` gains an `apiErrorCode` field with the raw backend string.

  Also fixes submit-time `404` retries: a `404` is only retried while the backend reports `ct_not_found` (still indexing); any other error code now fails immediately instead of being blindly retried for up to `set404RetryTimeout`.

## 0.6.1

### Patch Changes

- 670cda8: Prepare an alpha snapshot release.

## 0.6.0

### Minor Changes

- 566f126: Remove the legacy `TestBed` mock surface and stop auto-deploying `SimpleTest` through the Hardhat plugins. Core mock contracts still deploy automatically, while tests that need `SimpleTest` should deploy it explicitly from their own artifacts.

  This also removes `TEST_BED_ADDRESS` and cleans up duplicate `SimpleTest` exports from `@cofhe/mock-contracts`.

### Patch Changes

- bf23270: Upgrade `zustand` to 5.0.13 to pick up the upstream persist storage fix used by the SDK and React package.
- 2711f9b: Add hash-plus-proof (HPP) support to `EncryptInputsBuilder`.

  Calling `.asHashPlusProof()` on the builder transitions its type parameter to `HPP = true`, causing `.execute()` to return `HashPlusProofResult<T>` — a typed tuple of per-input `External*Hash` values followed by a single `ExternalHashProof`, matching the Solidity `externalEbool` / `externalEuint*` / `externalEaddress` type aliases.

  New public types exported from `@cofhe/sdk`:

  - `ExternalBoolHash`, `ExternalUint8Hash`, `ExternalUint16Hash`, `ExternalUint32Hash`, `ExternalUint64Hash`, `ExternalUint128Hash`, `ExternalAddressHash` — branded `0x${string}` types discriminated by `utype`
  - `ExternalHashProof` — branded `0x${string}` proof blob
  - `AnyExternalHash` — union of all `External*Hash` types
  - `EncryptableToExternalHashMap<E>` — maps a single `EncryptableItem` to its `External*Hash`
  - `ExternalItemHashes<T>` — maps an `EncryptableItem[]` tuple to the corresponding hash tuple
  - `HashPlusProofResult<T>` — `[...ExternalItemHashes<T>, ExternalHashProof]`

## 0.5.2

### Patch Changes

- 2fbb918: Retry transient submit-time `404 Not Found` responses in the threshold-network decryption flows used by `decryptForTx` and `decryptForView`.

  This adds a configurable `.set404RetryTimeout(timeoutMs)` builder option, defaults the retry window to 10 seconds, and keeps `decrypt` and `sealoutput` submit retry behavior aligned.

  Update the decryption docs to explain submit-time `404` retries, empty `requestId` values during request creation, and when to increase the retry timeout for slower backends.

## 0.5.1

### Patch Changes

- 342fd0f: Fix SSR compatibility (`@cofhe/sdk/web` no longer crashes Next.js builds with `self is not defined`) by lazy-loading `tfhe`. Align `@cofhe/mock-contracts` with `@fhenixprotocol/cofhe-contracts@^0.1.3` (updated `TestBed.sol` to use current decrypt API, added missing `ITaskManager` batch methods to `MockTaskManager.sol`).

## 0.5.0

### Minor Changes

- 788a6e2: Add `onPoll` callback support for decrypt polling (tx + view) so consumers can observe poll progress.

  - SDK decrypt helpers accept `onPoll` and emit `{ operation, requestId, attemptIndex, elapsedMs, intervalMs, timeoutMs }` once per poll attempt.
  - React wiring supports passing the callback end-to-end.
  - Docs updated with usage examples.

- 9a06012: Tighten permit validation and treat invalid permits as missing.

  - SDK: `PermitUtils.validate` now enforces schema + signed + not-expired (use `PermitUtils.validateSchema` for schema-only validation).
  - SDK: `ValidationResult.error` is now a typed union (`'invalid-schema' | 'expired' | 'not-signed' | null`).
  - React: rename `disabledDueToMissingPermit` to `disabledDueToMissingValidPermit` in read/decrypt hooks and token balance helpers, and disable reads when the active permit is invalid.

### Patch Changes

- 6c4084f: Add submit retries to the threshold-network decrypt flows used by both `decryptForTx` and `decryptForView` when the backend responds with `204 No Content` before a `request_id` is available.

  - When the submit endpoint returns `204` without a body, the SDK now retries until it receives a `request_id` or the existing poll timeout budget is exhausted.
  - These submit retries now emit `onPoll` callbacks, so consumers can observe retry progress before a request id exists.
  - Submit retries and status polling now share the same overall timeout budget.

- 503536a: Improve logging ergonomics across React + web SDK.

  - Add a configurable internal logger to `@cofhe/react` via `createCofheConfig({ react: { logger } })`.
  - Make `@cofhe/sdk` `createWebStorage` logging opt-in via `createWebStorage({ enableLog })`.

- a685cd4: **Breaking change: upgraded to tfhe v1.5.3.**
  Previous cofhesdk versions will no longer function.

## 0.4.0

### Patch Changes

- e446642: Switch `decryptForTx` to Threshold Network v2 decrypt (submit + poll)

## 0.3.2

### Patch Changes

- d4e86ea: Aligns with CTA encrypted variables bytes32 representation.

  - **@cofhe/hardhat-plugin**: `hre.cofhe.mocks.getTestBed()`, `getMockTaskManager()`, `getMockACL()`, `getMockThresholdNetwork()`, and `getMockZkVerifier()` now return typed contracts (typechain interfaces) instead of untyped `Contract`. `getPlaintext(ctHash)` and `expectPlaintext(ctHash, value)` now accept bytes32 ctHashes as `string` support cofhe-contracts 0.1.0 CTA changes.
  - **@cofhe/mock-contracts**: Export typechain-generated contract types (`TestBed`, `MockACL`, `MockTaskManager`, `MockZkVerifier`, `MockThresholdNetwork`) for use with the hardhat plugin. Typechain is run from artifact ABIs only; factory files are not generated.
  - **@cofhe/abi**: CTA-related types use `bytes32` (string) instead of `uint256`. Decryption and return-type helpers aligned with cofhe-contracts 0.1.0.
  - **@cofhe/sdk**: Decryption APIs (`decryptForTx`, `decryptForView`, and related builders) now also accept `string` for ciphertext hashes (bytes32) as well as `bigint`.

- 0feaf3f: `cofheClient.decryptForTx` returns a ready-to-use signature

## 0.3.1

### Patch Changes

- 370f0c7: no-op

## 0.3.0

### Minor Changes

- 35024b6: Remove `sdk` from function names and exported types. Rename:

  - `createCofhesdkConfig` -> `createCofheConfig`
  - `createCofhesdkClient` -> `createCofheClient`
  - `hre.cofhesdk.*` -> `hre.cofhe.*`
  - `hre.cofhesdk.createCofheConfig()` → `hre.cofhe.createConfig()`
  - `hre.cofhesdk.createCofheClient()` → `hre.cofhe.createClient()`
  - `hre.cofhesdk.createBatteriesIncludedCofheClient()` → `hre.cofhe.createClientWithBatteries()`

- 29c2401: implement decrypt-with-proof flows and related tests:

  - Implement production `decryptForTx` backed by Threshold Network `POST /decrypt`, with explicit permit vs global-allowance selection.
  - Rename mocks “Query Decrypter” -> “Threshold Network” and update SDK constants/contracts/artifacts accordingly.
  - Extend mock contracts + hardhat plugin to publish & verify decryption results on-chain, and add end-to-end integration tests.

- 650ea48: Align builder patterns in cofhe client api (`client.encryptInputs(..).encrypt()` and `client.decryptHandles(..).decrypt()`) to use the same terminator function `.execute()` instead of `.encrypt()`/`.decrypt()`.

  Rename `setStepCallback` of encryptInputs builder to `onStep` to improve ergonomics.

### Patch Changes

- 5467d77: Adds `config.mocks.encryptDelay: number | [number, number, number, number, number]` to allow configurable mock encryption delay. Defaults to 0 delay on hardhat to keep tests quick.
- 73b1502: Add `cofheClient.connection` getter which exposes inner connection state without using `getSnapshot()` reactive utility.

## 0.2.1

### Patch Changes

- 409bfdf: Add `hash` field to permits, calculated at permit creation time. Replaces `PermitUtils.getHash(permit)` with `permit.hash`.
- ac47e2f: Add `PermitUtils.checkValidityOnChain` to validate permits against the on-chain deployed ACL (source of truth).
- 8af1b70: Updated to Zod 4 for improved performance and type safety. Includes internal changes to validation schemas and error handling that should not affect external API usage.

## 0.2.0

### Minor Changes

- 8fda09a: Removes `Promise<boolean>` return type from `client.connect(...)`, instead throws an error if the connection fails.
- e0caeca: Adds `environment: 'node' | 'web' | 'hardhat' | 'react'` option to config. Exposed via `client.config.enviroment`. Automatically populated appropriately within the various `createCofhesdkConfig` functions.
- 2a9d6c5: Updated to new CoFHE /sealoutputV2 endpoint - uses polling to fetch decryption results instead of long running open HTTP connections.

### Patch Changes

- 4057a76: Add WebWorker for zkProve
- dba2759: Add getOrCreate permit functions
- 7c861af: Remove `initializationResults` from cofhesdk client.

## 0.1.1

### Patch Changes

- a1d1323: Add repository info to package.json of public packages to fix npm publish provenance issue.
- d232d11: Ensure publish includes correct src and dist files
- b6521fb: Update publish workflow to create versioning PR upon merge with changeset.

## 0.1.0

### Minor Changes

- 87fc8a0: Initial extraction from cofhejs. Split permit `create` into type specific creators: `createSelf`, `createShared`, and `importShared`
- 8d41cf2: Combine existing packages into more reasonable defaults. New package layout is @cofhe/sdk (includes all the core logic for configuring and creating a @cofhe/sdk client, encrypting values, and decrypting handles), mock-contracts, hardhat-plugin, and react.
- 738b9f5: Adding adapters for ethers5/6, Wagmi and HardHat
- a83facb: Prepare for initial release. Rename scope from `@cofhesdk` to `@cofhe` and rename `cofhesdk` package to `@cofhe/sdk`. Create `publish.yml` to publish `beta` packages on merged PR, and `latest` on changeset PR.
- 9a7c98e: Create core store, split initialize into `create` and `connect`, and port `encryptInputs` with improvements.
- 58e93a8: Migrate cofhe-mock-contracts and cofhe-hardhat-plugin into @cofhe/sdk.
- fdf26d4: Move storage handling to web/node targets; add `fheKeysStorage` config with environment-specific defaults.
- f5b8e25: Add @cofhe/sdk config type and parsing.
- 3b135a8: Create @cofhe/sdk/node and @cofhe/sdk/web

  Additional changes:

  - Fhe keys aren't fetched until `client.encryptInputs(...).encrypt()`, they aren't used anywhere else other than encrypting inputs, so their fetching is deferred until then.
  - Initializing the tfhe wasm is also deferred until `client.encryptInputs(...).encrypt()` is called (allows for deferred async initialization)

- 5b7c43b: Create @cofhe/sdk client, hook in permits.
  Create encryptInputs functionality. (+ mocks)
  Create decryptHandles functionality. (+ mocks)
  Improve @cofhe/sdk errors and error handling.

  fix - seal_output include error_message in failing Error.

### Patch Changes

- cba73fd: Add duration and context information to the step callback function for encryptInputs. Split fetch keys step into InitTfhe and FetchKeys.
  InitTfhe context includes a `tfheInitializationExecuted` indicating if tfhe was initialized (true) or already initialized (false).
  FetchKeys returns flags for whether the fhe and crs keys were fetch from remote (true) or from cache (false).
- 4bc8182: Add storage and key store

This changelog is maintained by Changesets and will be populated on each release.

- Do not edit this file by hand.
- Upcoming changes can be previewed with `pnpm changeset status --verbose`.
- Entries are generated when the Changesets "Version Packages" PR is created/merged.

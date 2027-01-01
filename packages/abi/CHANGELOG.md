# @cofhe/abi Changelog

## 1.1.0

### Patch Changes

- 511f34f: **@cofhe/abi**

  Corrects `transformEncryptedReturnTypes` to read the outputs of the overload selected by the call's `args`, now accepted as an optional fourth parameter. Previously it used the first ABI entry with that name, so a plaintext `5n` from an overloaded view could come back as `{ ctHash: 5n, utype: FheTypes.Uint64 }`, or an encrypted result as a raw `bytes32`.

  **@cofhe/react**

  Corrects `useCofheReadContract` to return the result of the overload its `args` select when reading an overloaded view function.

- Updated dependencies [90621f0]
- Updated dependencies [da28ffb]
- Updated dependencies [2ea3a8b]
- Updated dependencies [142bfc9]
- Updated dependencies [800cdb3]
- Updated dependencies [6b902e7]
- Updated dependencies [d7883a8]
- Updated dependencies [06348ba]
- Updated dependencies [2018d8b]
- Updated dependencies [dddb2ad]
- Updated dependencies [ed2841a]
- Updated dependencies [6b27a69]
- Updated dependencies [a430437]
- Updated dependencies [bb176a3]
- Updated dependencies [43d84b9]
- Updated dependencies [e7c9ad8]
- Updated dependencies [ddd7026]
- Updated dependencies [31aa47f]
- Updated dependencies [81acc28]
- Updated dependencies [bc7a5ca]
- Updated dependencies [df1b2ee]
- Updated dependencies [d0ddf1c]
- Updated dependencies [044a677]
- Updated dependencies [bbd9b03]
- Updated dependencies [c653235]
- Updated dependencies [3db24cd]
- Updated dependencies [94229d7]
- Updated dependencies [4418149]
- Updated dependencies [0c947a4]
- Updated dependencies [b70a067]
- Updated dependencies [83c5be7]
- Updated dependencies [f8c6219]
- Updated dependencies [9803544]
- Updated dependencies [8fb65ec]
- Updated dependencies [1884ab2]
- Updated dependencies [2aae75c]
  - @cofhe/sdk@1.1.0

## 1.0.1

### Patch Changes

- Updated dependencies [fcc819c]
  - @cofhe/sdk@1.0.1

## 1.0.0

### Patch Changes

- 84ccdb7: For overloaded functions, `extractEncryptableValues` and `insertEncryptedValues` (and so `useCofheEncryptAndWriteContract`) now pick the overload by argument count, preferring the one with encrypted inputs. Previously they took the first ABI entry with that name, which could send the value unencrypted.
- b9ea2d4: Preserve positional tuple shapes when ABI components are unnamed while transforming encrypted inputs and return values.
- Updated dependencies [d711ce2]
- Updated dependencies [d711ce2]
- Updated dependencies [5a192ee]
- Updated dependencies [757e448]
- Updated dependencies [73d5297]
- Updated dependencies [6dcfb7d]
- Updated dependencies [8fad647]
- Updated dependencies [a4fcea7]
  - @cofhe/sdk@1.0.0

## 0.8.0

### Patch Changes

- 9dacf73: `extractEncryptableValues` and `insertEncryptedValues` now handle arrays of structs (`tuple[]` / `tuple[N]`): each element is walked as its own tuple, with fixed-size lengths enforced. Previously the array itself was processed as a single tuple, so the named-component lookups found nothing — extraction handed `undefined` to the encryptable transform instead of the real plaintext, and insertion consumed no hashes and collapsed the argument to `{}`. This broke any write taking a struct array (e.g. a batch submission taking `Order[]` through `useCofheWriteContract`), and dropped plain struct-array arguments even when they carried no encrypted fields. Mirrors the same fix made to `transformEncryptedReturnTypes` for struct-array returns.
- 7529d66: `transformEncryptedReturnTypes` now handles arrays of structs (`tuple[]` / `tuple[N]`): each element is transformed as its own tuple, with fixed-size lengths enforced. Previously the array itself was processed as a single tuple — the named-component lookups found nothing and the whole result collapsed to `{}`, breaking any read whose return type is a struct array (e.g. a batch getter returning `Order[]` through `useCofheReadContract`). A stray `console.log` in the transform was also removed.
- Updated dependencies [17ff23e]
- Updated dependencies [0fe40c3]
- Updated dependencies [6f7a4c5]
- Updated dependencies [552d118]
- Updated dependencies [22eebcc]
- Updated dependencies [42fccae]
  - @cofhe/sdk@0.8.0

## 0.7.1

### Patch Changes

- @cofhe/sdk@0.7.1

## 0.7.0

### Minor Changes

- fb87d91: Migrate `cofheClient.encryptInputs` from one-signature-per-ciphertext to the new batch verification scheme (one signature per batch, per `FhenixProtocol/cofhe-contracts#78`).

  **Breaking:** `EncryptInputsBuilder.execute()` now always returns `[...hashes, signature]` (`HashPlusProofResult<T>`) instead of an array of per-item `EncryptedItemInput` structs. `EncryptedItemInput` and its per-type aliases (`EncryptedBoolInput`, `EncryptedUint8Input`, etc.) are removed, along with `EncryptInputsBuilder.asHashPlusProof()` (no longer needed - it's the only shape now). `@cofhe/abi`'s `extractEncryptableValues`/`insertEncryptedValues` now detect `external*` ABI types instead of `struct InEuintXX`, with a new calling convention: any function with encrypted inputs must end with a plain `bytes` parameter to receive the shared batch signature. `@cofhe/foundry-plugin`'s `CofheClient.createIn*` helpers are renamed to `createExternal*` (`createInEuint32` → `createExternalEuint32`, etc.) and now return an `external*` handle plus a batch signature rather than an `InEuintXX` struct; the `createIn*_asHashPlusProof` variants are removed as redundant. See the [0.7.0 migration guide](https://cofhesdk.fhenix.io/migrating-to-0-7-0) for the full list of changes and what contract authors need to update.

- fb87d91: Find the batch-signature parameter by pairing instead of position: it is now the plain `bytes` immediately after the contiguous run of `external*` inputs, not necessarily the function's last parameter. ERC-7984-style `*AndCall` ABIs (`..., externalEuint64 amount, bytes inputProof, bytes data`) now work in `extractEncryptableValues` / `insertEncryptedValues` / `useCofheEncryptAndWriteContract`, and `CofheInputArgsPreTransform` drops that slot wherever it sits. Non-adjacent `external*` inputs now throw — they share one signature, so there is no unambiguous slot. ABIs with the signature already last are unaffected.

### Patch Changes

- Updated dependencies [fb87d91]
- Updated dependencies [fb87d91]
- Updated dependencies [fb87d91]
- Updated dependencies [fb87d91]
- Updated dependencies [fb87d91]
- Updated dependencies [d4d662f]
- Updated dependencies [fb87d91]
- Updated dependencies [f01cac7]
  - @cofhe/sdk@0.7.0

## 0.6.1

### Patch Changes

- Updated dependencies [670cda8]
  - @cofhe/sdk@0.6.1

## 0.6.0

### Patch Changes

- Updated dependencies [bf23270]
- Updated dependencies [2711f9b]
- Updated dependencies [566f126]
  - @cofhe/sdk@0.6.0

## 0.5.2

### Patch Changes

- Updated dependencies [2fbb918]
  - @cofhe/sdk@0.5.2

## 0.5.1

### Patch Changes

- Updated dependencies [342fd0f]
  - @cofhe/sdk@0.5.1

## 0.5.0

### Patch Changes

- a685cd4: **Breaking change: upgraded to tfhe v1.5.3.**
  Previous cofhesdk versions will no longer function.
- Updated dependencies [6c4084f]
- Updated dependencies [788a6e2]
- Updated dependencies [9a06012]
- Updated dependencies [503536a]
- Updated dependencies [a685cd4]
  - @cofhe/sdk@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [e446642]
  - @cofhe/sdk@0.4.0

## 0.3.2

### Patch Changes

- d4e86ea: Aligns with CTA encrypted variables bytes32 representation.

  - **@cofhe/hardhat-plugin**: `hre.cofhe.mocks.getTestBed()`, `getMockTaskManager()`, `getMockACL()`, `getMockThresholdNetwork()`, and `getMockZkVerifier()` now return typed contracts (typechain interfaces) instead of untyped `Contract`. `getPlaintext(ctHash)` and `expectPlaintext(ctHash, value)` now accept bytes32 ctHashes as `string` support cofhe-contracts 0.1.0 CTA changes.
  - **@cofhe/mock-contracts**: Export typechain-generated contract types (`TestBed`, `MockACL`, `MockTaskManager`, `MockZkVerifier`, `MockThresholdNetwork`) for use with the hardhat plugin. Typechain is run from artifact ABIs only; factory files are not generated.
  - **@cofhe/abi**: CTA-related types use `bytes32` (string) instead of `uint256`. Decryption and return-type helpers aligned with cofhe-contracts 0.1.0.
  - **@cofhe/sdk**: Decryption APIs (`decryptForTx`, `decryptForView`, and related builders) now also accept `string` for ciphertext hashes (bytes32) as well as `bigint`.

- Updated dependencies [d4e86ea]
- Updated dependencies [0feaf3f]
  - @cofhe/sdk@0.3.2

## 0.3.1

### Patch Changes

- 370f0c7: no-op
- Updated dependencies [370f0c7]
  - @cofhe/sdk@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [35024b6]
- Updated dependencies [5467d77]
- Updated dependencies [73b1502]
- Updated dependencies [29c2401]
- Updated dependencies [650ea48]
  - @cofhe/sdk@0.3.0

## 0.2.1

### Patch Changes

- be9bfd9: Fix deployment include `dist` folder.
- Updated dependencies [409bfdf]
- Updated dependencies [ac47e2f]
- Updated dependencies [8af1b70]
  - @cofhe/sdk@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [8fda09a]
- Updated dependencies [4057a76]
- Updated dependencies [dba2759]
- Updated dependencies [e0caeca]
- Updated dependencies [7c861af]
- Updated dependencies [2a9d6c5]
  - @cofhe/sdk@0.2.0

---
'@cofhe/sdk': minor
---

**Breaking:** Removes fourteen names from `@cofhe/sdk` that were plumbing between the SDK's own entry points and had no use in an app: `CofheClientParams`, `CofheInternalConfig`, `getCofheConfigItem`, `CofheErrorParams`, `ProvingWorker`, `ZkBuilderAndCrsGenerator`, `KeysTarget`, `FheKeyDeserializer`, `TfheInitializer`, `KeysStorageStatus`, `EncryptedNumber`, `FheAllUTypes`, `FheUintUTypes` and `TFHE_RS_ZK_MAX_BITS`. Read a config value with `config[key]` in place of `getCofheConfigItem(config, key)`.

Deprecates `createKeysStore`, `KeysStore`, `KeysStorage`, `fheTypeToString` and `TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT`. They still work and will be removed in a future release; the client fetches and stores the FHE keys by itself.

Changes `CONNECT_STORE_DEFAULTS`, `assertNoRenamedConfigKeys`, `COFHE_ADDRESS_BOOK_ADDRESS`, `TASK_MANAGER_ID`, the six `MOCKS_*` constants, `Primitive` and `LiteralToPrimitive` to `@internal`: they stay exported for the other `@cofhe/*` packages, but are not a supported API.

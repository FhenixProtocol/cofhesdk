---
'@cofhe/sdk': minor
---

**Breaking:** Removes nineteen names from `@cofhe/sdk` that were plumbing between the SDK's own entry points and had no use in an app: `CofheClientParams`, `CofheInternalConfig`, `getCofheConfigItem`, `CofheErrorParams`, `ProvingWorker`, `ZkBuilderAndCrsGenerator`, `KeysTarget`, `FheKeyDeserializer`, `TfheInitializer`, `KeysStorageStatus`, `createKeysStore`, `KeysStore`, `KeysStorage`, `fheTypeToString`, `EncryptedNumber`, `FheAllUTypes`, `FheUintUTypes`, `TFHE_RS_ZK_MAX_BITS` and `TFHE_RS_SAFE_SERIALIZATION_SIZE_LIMIT`. Read a config value with `config[key]` in place of `getCofheConfigItem(config, key)`. The client fetches and stores the FHE keys by itself; for storage of your own, pass an object with `getItem`, `setItem` and `removeItem` as `fheKeyStorage` in the config.

Changes `CONNECT_STORE_DEFAULTS`, `assertNoRenamedConfigKeys`, `COFHE_ADDRESS_BOOK_ADDRESS`, `TASK_MANAGER_ID`, the six `MOCKS_*` constants, `Primitive` and `LiteralToPrimitive` to `@internal`: they stay exported for the other `@cofhe/*` packages, but are not a supported API.

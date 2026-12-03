---
'@cofhe/react': patch
---

Every hook in the main entry now exports the types of what it takes and returns, named after the hook: `Use<Hook>Parameters` (first argument), `Use<Hook>QueryOptions` or `Use<Hook>Options` (second argument, where there is one), `Use<Hook>Variables` (what the returned mutation is called with) and `Use<Hook>ReturnType`. For example `UseCofheDecryptParameters`, `UseCofheDecryptQueryOptions` and `UseCofheDecryptReturnType`. `CofheACPInput` and `CofheShareLabel` are exported from the main entry too.

The former names keep working and are deprecated: `UseCofheReadContractResult`, `UseCofheReadContractsResult`, `UseCofheShareLabelsResult`, `UseCofheDecryptResult` (now `...ReturnType`), `useCofheWriteContractOptions` (now `UseCofheWriteContractParameters`), `UseCofheEncryptOptions` (now `UseCofheEncryptParameters`), `EncryptInputsVariables` (now `UseCofheEncryptVariables`) and `CreateACPArgs` (now `UseCofheCreateACPVariables`).

---
'@cofhe/sdk': minor
---

Adds FHE type names to `decryptForView`: `client.decryptForView(handle, 'uint64')` works as well as `FheTypes.Uint64`. An unknown name throws `INVALID_ARGUMENT` listing the supported names.

Changes `createCofheClient` from `@cofhe/sdk/node` to return `CofheClient<TConfig>`, typed by the config passed in, as the `@cofhe/sdk/web` one does.

Adds a package README with the entrypoints, the encrypt and decrypt flows and the error codes, and documents each client method with an example and the errors it throws.

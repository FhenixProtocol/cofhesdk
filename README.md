# CoFHE SDK

This repository contains the tooling for interacting with Fhenix's CoFHE coprocessor.

## Packages

- `@cofhe/sdk` — core SDK for fetching FHE keys, encrypting inputs, decrypting handles, and working with ACPs via subpath modules such as `@cofhe/sdk/adapters`, `@cofhe/sdk/acps`, `@cofhe/sdk/web`, and `@cofhe/sdk/node`.
- `@cofhe/react` — React hooks and components for CoFHE-enabled frontends.
- `@cofhe/abi` — shared contract ABIs.
- `@cofhe/mock-contracts` — local mock contracts for testing CoFHE flows.
- `@cofhe/hardhat-plugin` — Hardhat 2 integration for deploying and using the mock stack.
- `@cofhe/hardhat-3-plugin` — Hardhat 3 integration.
- `@cofhe/foundry-plugin` — Foundry helpers for CoFHE contract tests.
- `@cofhe/site` — documentation site (not published to npm).

The repository also contains shared TypeScript and ESLint configuration packages under `packages/`.

## Requirements

- Node.js 18 or newer
- pnpm 8.15.6

## Development

Install dependencies:

```bash
pnpm install
```

Build the packages:

```bash
pnpm build
```

Run the test suite:

```bash
pnpm test
```

Useful repository-wide commands:

```bash
pnpm lint
pnpm check:types
pnpm check:formatting
pnpm format
```

## Documentation

Run the documentation site locally with:

```bash
pnpm docs
```

The SDK documentation is published at [cofhesdk.fhenix.io](https://cofhesdk.fhenix.io). For CoFHE itself and the `FHE.sol` contract library, see [cofhe-docs.fhenix.zone](https://cofhe-docs.fhenix.zone).

## Examples

Example applications live in [`examples/`](./examples). See [`examples/README.md`](./examples/README.md) for the current example setup and usage instructions.

## Migration

`cofheClient.encryptInputs(...).execute()` returns `[...hashes, signature]` — one `external*` handle per input followed by a single signature authenticating the whole batch — replacing the old per-item `CofheInUint8`/`EncryptedUint8Input` structs. `setConsumingContract(address)` is required before `execute()`.

See the [0.7.0 migration guide](https://cofhesdk.fhenix.io/migrating-to-0-7-0), or run the [migration skill](skills/cofhe-migrate-0-6-to-0-7) against your project.

## Versioning and releases

This monorepo uses [Changesets](https://github.com/changesets/changesets) for package versioning and release notes.

Create a changeset for package changes with:

```bash
pnpm changeset
```

Add a changeset only when a published package changes. Changes to docs, `@cofhe/site`, the examples, or the private config packages don't need one. Keep the changeset short and written for consumers of the package, and call out breaking changes.

## CI workflows

The actions the workflows use are locked in `.github/workflows/actions.lock`, GitHub's [workflow dependency lockfile](https://docs.github.com/en/actions/how-tos/secure-your-work/lock-workflow-dependencies). After adding a workflow or changing a `uses:` line, run `gh actions-lock` at the repo root and commit the updated file with the change. It is a GitHub CLI extension: `gh extension install github/gh-actions-lock`.

## Internal APIs

Some exports are used internally and are not a supported API. They are marked `@internal` in their JSDoc, are not documented on the docs site, and may change in any release without a major version bump. Do not build on them, and do not open PRs that extend them; they are not a supported API. The SDK's debug request interceptors (`setCofheDebugInterceptors`, `getCofheDebugInterceptors`, `cofheFetch`) and the React UI components in `@cofhe/react/ui` (the floating button and `CofheEncryptInput`) are the current examples.

## Notes

- FHE keys are fetched only when `client.encryptInputs(...).execute()` is called because they are only needed for input encryption.
- TFHE WASM initialization is also deferred until `client.encryptInputs(...).execute()` is called.

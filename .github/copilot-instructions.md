# Project Guidelines

## Architecture

- This repository is a pnpm + Turbo monorepo. Use workspace-aware commands from the repo root unless a package README or script clearly requires a package-local command.
- The main package boundaries are:
  - `packages/sdk`: core CoFHE SDK, including encryption, decryption, adapters, acps, chains, and the `@cofhe/sdk/node` and `@cofhe/sdk/web` entrypoints.
  - `packages/react`: React hooks and UI built on top of `@cofhe/sdk`.
  - `packages/mock-contracts`: Solidity mock contracts used for local CoFHE testing.
  - `packages/hardhat-plugin`: Hardhat integration and mock deployment utilities.
  - `packages/hardhat-3-plugin`: Hardhat 3 integration and
    mock deployment utilities.
  - `packages/foundry-plugin`: Foundry mock deployment and
    testing setup and utility contracts.
  - `packages/site`: Vocs documentation site.
- Mock mode versus production mode is a core architectural split. Before changing encryption, decryption, mock contracts, or Hardhat integration, read `ARCHITECTURE.md` and preserve behavior in both modes.
- Prefer existing public package entrypoints and subpath exports. Do not introduce cross-package imports into private internals when a package already exposes a supported entrypoint.

## Build And Test

- Use `pnpm` in this repo. The workspace is configured around `pnpm` and `turbo`.
- Prefer the smallest relevant command for the area you changed instead of running the whole workspace.
- Common root commands:
  - `pnpm build`
  - `pnpm lint`
  - `pnpm check:types`
  - `pnpm test`
  - `pnpm check:circles`
- `packages/site` requires Node `>=22`. The rest of the monorepo declares Node `>=18`, so avoid site commands unless the active Node version is compatible.
- If a `packages/site` build or dev command fails because the shell is on an older Node version, retry with an installed `nvm` Node 22 runtime before treating the task as blocked.
- `packages/mock-contracts` may rely on Foundry tools such as `forge` for full local builds and contract artifacts.

## Conventions

- Keep changes scoped to the package that owns the behavior. Follow existing script names and config inheritance from `packages/eslint-config` and `packages/tsconfig` instead of introducing package-specific variations without a clear reason.
- In TypeScript source and tests, prefer extensionless internal imports (for example `../index`) unless a package/file explicitly requires a runtime `.js` extension for resolution.
- Hardhat mock deployment is automatic in many local flows. Account for `COFHE_SKIP_MOCKS_DEPLOY=1` when working on tests or scripts that need manual control over mock deployment.
- Preserve the SDK's public export surface in `packages/sdk/package.json`. Changes to subpath exports or runtime targets usually require corresponding updates across consumers.
- When working in docs or examples, prefer linking to existing package APIs and architecture docs rather than duplicating long explanations in code comments.
- Exports marked `@internal` (see "Internal APIs" in `README.md`) are not a supported API. Don't extend them or build on them in a PR.
- Every name a published package exports, value or type, has a short JSDoc that tells a consumer, without other context, what the export is and why it is exported. The `api-surface` tests check that one is there; see "JSDoc on exports" in `.memory/documentation.md`.
- Every PR that changes a published package adds one changeset. Write its text for a developer reading the release notes, following `.memory/changesets.md`.

## References

- `ARCHITECTURE.md` for mock-versus-production behavior and flow diagrams.
- `README.md` for the package map and top-level development commands.
- `packages/hardhat-plugin/README.md` for mock deployment behavior and Hardhat utilities.
- `packages/site/README.md` for documentation-site specifics.
- `.memory/changesets.md` for how to write changeset text.

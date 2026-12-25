import {
  type ImportSharedACPOptions,
  ACPUtils,
  type CreateSelfACPOptions,
  type CreateSharingACPOptions,
  type ACP,
  acpStore,
  type SerializedACP,
  type SelfACP,
  type RecipientACP,
  type IncomingShare,
  type SharingACP,
  type ACPHashFields,
  type ACPAccessStatus,
  ACP_REVOKER_ABI,
  ACP_SHARE_REGISTRY_ABI,
  toChainShare,
  computeShareId,
  readSharesFor,
  readShare,
  decodeShareAppKey,
  encodeShareMetadata,
  type PostedShare,
  type ShareLabel,
  getAclServedAddresses,
  clearAclServedAddresses,
} from '@/acps';

import { type Hex, type PublicClient, zeroAddress } from 'viem';
import type { WalletClientWithAccount } from './utils.js';

// HELPERS

// Store an ACP without changing which acp is active.
const storeACP = async (acp: ACP, publicClient: PublicClient, walletClient: WalletClientWithAccount) => {
  const chainId = await publicClient.getChainId();
  const account = walletClient.account.address;

  acpStore.setACP(chainId, account, acp);
};

// Store an ACP AND select it as the active acp.
const storeActiveACP = async (acp: ACP, publicClient: PublicClient, walletClient: WalletClientWithAccount) => {
  await storeACP(acp, publicClient, walletClient);
  const chainId = await publicClient.getChainId();
  const account = walletClient.account.address;
  acpStore.setActiveACPHash(chainId, account, acp.hash);
};

// Generic function to handle acp creation with error handling.
// `activate` controls whether the new acp becomes the connected account's active acp — true for
// self acps and, by default, imported acps (the connected user decrypts with them); false for
// sharing acps (delegated to a recipient, never the issuer's own active acp) and for imports
// made with `activate: false`.
const createACPWithSign = async <T, TACP extends ACP>(
  options: T,
  publicClient: PublicClient,
  walletClient: WalletClientWithAccount,
  acpMethod: (options: T, publicClient: PublicClient, walletClient: WalletClientWithAccount) => Promise<TACP>,
  activate = true
): Promise<TACP> => {
  const acp = await acpMethod(options, publicClient, walletClient);
  if (activate) {
    await storeActiveACP(acp, publicClient, walletClient);
  } else {
    await storeACP(acp, publicClient, walletClient);
  }
  return acp;
};

// CREATE

/**
 * Create an ACP usable by the connected user
 * Stores the acp and selects it as the active acp
 * @param options - The options for creating a self acp
 * @returns The created acp or error
 */
const createSelf = async (
  options: CreateSelfACPOptions,
  publicClient: PublicClient,
  walletClient: WalletClientWithAccount
): Promise<SelfACP> => {
  return createACPWithSign(options, publicClient, walletClient, ACPUtils.createSelfAndSign);
};

const createSharing = async (
  options: CreateSharingACPOptions,
  publicClient: PublicClient,
  walletClient: WalletClientWithAccount
): Promise<SharingACP> => {
  // A sharing acp is delegated to a recipient — it is never the issuer's own active acp, so
  // creating one only stores it (unlike self/imported acps, which activate).
  return createACPWithSign(options, publicClient, walletClient, ACPUtils.createSharingAndSign, false);
};

/** Options for importing a shared acp. */
export type ImportActivationOptions = {
  /**
   * Make the imported acp the active one. Defaults to `true`.
   * With `false` the acp is only stored: decrypts that use the active acp keep using the current one,
   * and the imported acp is used only where it is passed explicitly (e.g. `.withACP(acp)`).
   */
  activate?: boolean;
};

/** Options for importing a shared acp: activation, and the recipient's own name for it. */
export type ImportSharedOptions = ImportActivationOptions & {
  /**
   * The name of the imported acp. Defaults to "Shared by 0x1234…abcd" (its issuer); the issuer's
   * own name for the share is not exported and is ignored if present.
   */
  name?: string;
};

const importShared = async (
  options: ImportSharedACPOptions | string,
  publicClient: PublicClient,
  walletClient: WalletClientWithAccount,
  { activate = true, name }: ImportSharedOptions = {}
): Promise<RecipientACP> => {
  return createACPWithSign(
    options,
    publicClient,
    walletClient,
    (o, pc, wc) => ACPUtils.importSharedAndSign(o, pc, wc, { name }),
    activate
  );
};

// ACP UTILS

const getHash = (acp: ACPHashFields) => {
  return ACPUtils.getHash(acp);
};

const exportShared = (acp: ACP) => {
  return ACPUtils.export(acp);
};

const serialize = (acp: ACP) => {
  return ACPUtils.serialize(acp);
};

const deserialize = (serialized: SerializedACP) => {
  return ACPUtils.deserialize(serialized);
};

// GET

const getACP = (chainId: number, account: string, hash: string): ACP | undefined => {
  return acpStore.getACP(chainId, account, hash);
};

const getACPs = (chainId: number, account: string): Record<string, ACP> => {
  return acpStore.getACPs(chainId, account);
};

const getActiveACP = (chainId: number, account: string): ACP | undefined => {
  return acpStore.getActiveACP(chainId, account);
};

const getActiveACPHash = (chainId: number, account: string): string | undefined => {
  return acpStore.getActiveACPHash(chainId, account);
};

const selectActiveACP = (chainId: number, account: string, hash: string): void => {
  acpStore.setActiveACPHash(chainId, account, hash);
};

// GET OR CREATE

/**
 * Get the active self acp if a valid one exists, otherwise create a new one.
 *
 * An active acp is reused only when it is a self acp and is still valid
 * (signed and not expired at `nowSec`). An expired or otherwise invalid active acp is
 * treated as missing and a fresh acp is created.
 *
 * @param publicClient - The public client
 * @param walletClient - The wallet client
 * @param chainId - Optional chain ID (will use publicClient if not provided)
 * @param account - Optional account (will use walletClient if not provided)
 * @param options - The options for creating a self acp
 * @param nowSec - The time to check expiry at, in unix seconds (defaults to the local clock)
 * @returns The existing valid acp or a newly created one
 */
const getOrCreateSelfACP = async (
  publicClient: PublicClient,
  walletClient: WalletClientWithAccount,
  chainId?: number,
  account?: string,
  options?: CreateSelfACPOptions,
  nowSec?: number
): Promise<ACP> => {
  const _chainId = chainId ?? (await publicClient.getChainId());
  const _account = account ?? walletClient.account.address;

  // Try to get active acp first
  const activeACP = await getActiveACP(_chainId, _account);

  if (activeACP && activeACP.type === 'self' && ACPUtils.isValid(activeACP, nowSec).valid) {
    return activeACP;
  }

  // No active acp, wrong type, or expired/invalid - create new one
  return createSelf(options ?? { issuer: _account, name: 'Autogenerated Self ACP' }, publicClient, walletClient);
};

/**
 * Return the active acp if it is already a valid sharing acp, otherwise create and store a
 * new sharing acp.
 *
 * The newly created acp is NOT activated: a sharing acp is delegated to a recipient and is
 * never the issuer's own active acp. (The existing-active branch only matches if a sharing
 * acp was made active by other means, e.g. `selectActiveACP`.)
 *
 * @param publicClient - The public client
 * @param walletClient - The wallet client
 * @param options - The options for creating a sharing acp (required)
 * @param chainId - Optional chain ID (will use publicClient if not provided)
 * @param account - Optional account (will use walletClient if not provided)
 * @param nowSec - The time to check expiry at, in unix seconds (defaults to the local clock)
 * @returns The existing valid active sharing acp, or a newly created (unactivated) one
 */
const getOrCreateSharingACP = async (
  publicClient: PublicClient,
  walletClient: WalletClientWithAccount,
  options: CreateSharingACPOptions,
  chainId?: number,
  account?: string,
  nowSec?: number
): Promise<ACP> => {
  const _chainId = chainId ?? (await publicClient.getChainId());
  const _account = account ?? walletClient.account.address;

  // Try to get active acp first
  const activeACP = await getActiveACP(_chainId, _account);

  if (activeACP && activeACP.type === 'sharing' && ACPUtils.isValid(activeACP, nowSec).valid) {
    return activeACP;
  }

  return createSharing(options, publicClient, walletClient);
};

// CONFIG DEFAULTS

/**
 * Applies the config's ACP defaults to creation options. Explicit user options always win:
 *  - expiration: injected only when the options carry none, `defaultExpiration` seconds
 *    after the latest block's timestamp (`blockTimestamp` when the caller already fetched it)
 *  - revoker: injected only when the options carry NO revoker pair. The contract is the
 *    config's `defaultRevoker` for the chain, else the one the ACL serves; the id
 *    (`revokerData`) is the latest block's timestamp; when `revokeAllAt(issuer) >= latest`
 *    it waits for a block whose timestamp is past `revokeAllAt(issuer)` so an ACP created right
 *    after `revokeAllExisting()` is neither mass-revoked nor future-dated ("every acp revocable by default")
 *  - contracts: injected only when the options carry NO scope fields at all —
 *    injecting scope makes the created acp non-global by default
 */
const applyACPDefaultsFromChain = async <
  T extends {
    issuer?: string;
    expiration?: number;
    revokerData?: number;
    revokerContract?: string;
    scope?: number;
    contracts?: string[];
    handles?: (bigint | number | string)[];
  },
>(
  options: T,
  acpConfig: { defaultRevoker?: Record<number, Hex>; defaultContractScopes?: Record<number, Hex[]> } | undefined,
  publicClient: PublicClient,
  chainId: number,
  defaultExpiration?: number,
  blockTimestamp?: number
): Promise<T> => {
  const result = { ...options };
  const latestBlockTimestamp = async () => (blockTimestamp ??= await getLatestBlockTimestamp(publicClient));

  if (options.expiration == null && defaultExpiration != null) {
    result.expiration = (await latestBlockTimestamp()) + defaultExpiration;
  }

  const hasRevokerOptions = options.revokerData != null || options.revokerContract != null;
  if (!hasRevokerOptions) {
    const defaultRevoker =
      acpConfig?.defaultRevoker?.[chainId] ?? (await getAclServedAddresses(publicClient, chainId)).defaultRevoker;
    if (defaultRevoker != null) {
      let revokerData = await latestBlockTimestamp();
      if (options.issuer != null && options.issuer !== '') {
        let revokeAllAt: bigint | undefined;
        try {
          revokeAllAt = await publicClient.readContract({
            address: defaultRevoker as Hex,
            abi: ACP_REVOKER_ABI,
            functionName: 'revokeAllAt',
            args: [options.issuer as Hex],
          });
        } catch (err) {
          // Custom revokers implementing only IPermissionCustomIdValidator may not expose revokeAllAt.
          // Rethrow transient RPC/network failures instead of silently falling back to a revoked id.
          if (!isMissingRevokeAllAtError(err)) throw err;
        }
        if (revokeAllAt != null && revokeAllAt > 0n && revokeAllAt >= BigInt(revokerData)) {
          // `revokeAllAt + 1` would be ahead of the chain clock, and `ACPTimestampRevoker.disabled`
          // rejects future-dated ids (`id > block.timestamp`) until the chain catches up; it would
          // also borrow the id that later ACPs get in that second. Wait for a block whose timestamp
          // is past `revokeAllAt` and use that block's timestamp instead.
          revokerData = await waitForBlockTimestampAfter(publicClient, revokeAllAt);
        }
      }
      result.revokerContract = defaultRevoker;
      result.revokerData = revokerData;
    }
  }

  const defaultContracts = acpConfig?.defaultContractScopes?.[chainId];
  const hasScopeOptions = options.scope != null || options.contracts != null || options.handles != null;
  if (defaultContracts != null && defaultContracts.length > 0 && !hasScopeOptions) {
    result.contracts = defaultContracts;
  }

  return result;
};

const REVERT_ERROR_NAMES = new Set([
  'ContractFunctionRevertedError',
  'ContractFunctionZeroDataError',
  'ExecutionRevertedError',
]);

const REVERT_MESSAGE_RE =
  /execution reverted|reverted with(?:out)?|vm exception while processing transaction:\s*reverted|function selector was not recognized|could not decode result data\s*\(\s*value="0x"|returned no data \("0x"\)|return data:\s*0x[a-f0-9]{8,}|custom error\s+0x[a-f0-9]{8,}/i;

/**
 * True when reading `revokeAllAt` failed because the revoker contract reverted or returned
 * empty data (`"0x"`), e.g. a custom revoker that does not implement `revokeAllAt`.
 * Returns false for transient RPC/transport errors and generic decode/provider failures
 * so callers rethrow them instead of falling back to a potentially revoked id.
 */
const isMissingRevokeAllAtError = (err: unknown): boolean => {
  if (err == null || typeof err !== 'object') return false;

  const isRevertNode = (node: unknown): boolean => {
    if (node == null || typeof node !== 'object') return false;
    const rec = node as { name?: unknown; code?: unknown; value?: unknown };
    if (typeof rec.name === 'string' && REVERT_ERROR_NAMES.has(rec.name)) return true;
    if (rec.code === 'BAD_DATA' && rec.value === '0x') return true;
    return false;
  };

  const walk = (err as { walk?: unknown }).walk;
  if (typeof walk === 'function') {
    try {
      if (walk.call(err, isRevertNode)) return true;
    } catch {
      // Ignore defective custom walk implementations and fall through to property inspection.
    }
  }

  const seen = new Set<object>();
  let cur: unknown = err;
  while (cur != null && typeof cur === 'object' && !seen.has(cur)) {
    seen.add(cur);
    if (isRevertNode(cur)) return true;
    const rec = cur as { details?: unknown; shortMessage?: unknown; message?: unknown; cause?: unknown };
    for (const field of [rec.details, rec.shortMessage, rec.message]) {
      if (typeof field === 'string' && REVERT_MESSAGE_RE.test(field)) return true;
    }
    cur = rec.cause;
  }

  return false;
};

/**
 * The chain-aware time source for acp defaults: the latest block timestamp, not the
 * local clock. The chain checks both against `block.timestamp` of the LAST block (the
 * revoker rejects future-dated ids, the ACL rejects a past expiration), so a local clock
 * off from the chain (or a chain with sparse blocks) would otherwise make a freshly
 * created acp unusable.
 */
/** How often to re-read the latest block while waiting for the chain clock to pass `revokeAllAt`. */
const REVOKE_ALL_WAIT_POLL_MS = 1_000;
/** Upper bound on that wait, so a chain that stops producing blocks fails loudly instead of hanging. */
const REVOKE_ALL_WAIT_TIMEOUT_MS = 120_000;

/**
 * Polls the latest block until its timestamp is strictly greater than `revokeAllAt`, and returns
 * that timestamp. The result is `> revokeAllAt` (not mass-revoked) and `<= block.timestamp`
 * (not future-dated), so a default ACP created right after `revokeAllExisting()` is usable at once.
 */
const waitForBlockTimestampAfter = async (publicClient: PublicClient, revokeAllAt: bigint): Promise<number> => {
  const deadline = Date.now() + REVOKE_ALL_WAIT_TIMEOUT_MS;
  for (;;) {
    const timestamp = await getLatestBlockTimestamp(publicClient);
    if (BigInt(timestamp) > revokeAllAt) return timestamp;
    if (Date.now() >= deadline) {
      throw new Error(
        `ACP defaults timed out waiting for a block timestamp after revokeAllAt ${revokeAllAt.toString()} ` +
          `(latest block timestamp ${timestamp}); retry creating the ACP once the chain advances`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, REVOKE_ALL_WAIT_POLL_MS));
  }
};

const getLatestBlockTimestamp = async (publicClient: PublicClient): Promise<number> => {
  const block = await publicClient.getBlock();
  const timestamp = Number(block.timestamp);
  if (!Number.isSafeInteger(timestamp)) {
    throw new Error(
      `ACP defaults cannot represent the chain block timestamp ${block.timestamp.toString()} as a safe integer`
    );
  }
  return timestamp;
};

// REVOKE (on-chain, via the acp's revoker contract)

/**
 * Revoke a single acp on-chain via its revoker contract.
 * Only the acp's issuer can revoke it (enforced by the revoker: revocations
 * are keyed by msg.sender). The acp stays in local storage — on-chain
 * validation will reject it from the next block onwards.
 *
 * @returns the revocation transaction hash
 */
const revokeACP = async (acp: ACP, walletClient: WalletClientWithAccount): Promise<Hex> => {
  if (acp.revokerContract === zeroAddress || acp.revokerData === 0) {
    throw new Error('ACP is not revocable: it has no revoker (revokerContract/revokerData unset)');
  }
  if (walletClient.account.address.toLowerCase() !== acp.issuer.toLowerCase()) {
    throw new Error('Only the acp issuer can revoke it');
  }

  return walletClient.writeContract({
    address: acp.revokerContract,
    abi: ACP_REVOKER_ABI,
    functionName: 'revokeSingle',
    args: [BigInt(acp.revokerData)],
    account: walletClient.account,
    chain: walletClient.chain ?? null,
  });
};

/**
 * Revoke ALL of the caller's acps created up to now (O(1) on-chain:
 * a single threshold write on the revoker). ACPs created after this
 * transaction remain valid.
 *
 * @param revokerContract - the revoker to revoke against (defaults to the
 *   connected account's active acp's revoker when omitted)
 * @returns the revocation transaction hash
 */
const revokeAllACPs = async (
  walletClient: WalletClientWithAccount,
  publicClient: PublicClient,
  revokerContract?: Hex
): Promise<Hex> => {
  let revoker = revokerContract;
  if (revoker == null) {
    const chainId = await publicClient.getChainId();
    const active = getActiveACP(chainId, walletClient.account.address);
    revoker = active?.revokerContract;
  }
  if (revoker == null || revoker === zeroAddress) {
    throw new Error('No revoker contract: pass `revokerContract` or activate a revocable acp first');
  }

  return walletClient.writeContract({
    address: revoker,
    abi: ACP_REVOKER_ABI,
    functionName: 'revokeAllExisting',
    args: [],
    account: walletClient.account,
    chain: walletClient.chain ?? null,
  });
};

/**
 * The ACP on-chain status as a value instead of a revert (see `ACPAccessStatus`): validity
 * without a handle, and whether the ACP may read `handle` with one.
 */
const checkAccess = async (acp: ACP, publicClient: PublicClient, handle?: bigint | Hex): Promise<ACPAccessStatus> => {
  // The issuer half of a share carries no recipient signature (the recipient adds it on import), so
  // the ACL check would always fail it. What can change for the issuer is expiry and revocation.
  if (acp.type === 'sharing' && handle === undefined) {
    if (ACPUtils.isExpired(acp)) return 'expired';
    return (await isACPRevoked(acp, publicClient)) ? 'revoked' : 'valid';
  }
  return ACPUtils.checkAccessOnChain(acp, publicClient, handle);
};

/**
 * Check whether an ACP has been revoked (or is otherwise disabled) by its
 * revoker. Returns false for acps without a revoker (not revocable).
 */
const isACPRevoked = async (acp: ACP, publicClient: PublicClient): Promise<boolean> => {
  if (acp.revokerContract === zeroAddress || acp.revokerData === 0) return false;
  return publicClient.readContract({
    address: acp.revokerContract,
    abi: ACP_REVOKER_ABI,
    functionName: 'disabled',
    args: [acp.issuer, BigInt(acp.revokerData)],
  });
};

/**
 * What `shareOnChain` posts with a share: the labels of its handles (one per handle, in order;
 * encoded with `encodeShareMetadata`), or an already encoded metadata blob. Written once, with the
 * share. Omitted, the labels the acp was created with are posted (`createSharing({ labels })`),
 * or none. `appKey` goes with given labels; a client configured with `acp: { app }` fills it in.
 */
export type ShareOnChainOptions = { labels?: readonly ShareLabel[]; metadata?: Hex; appKey?: Hex };

const metadataOf = (acp: ACP, { labels, metadata, appKey }: ShareOnChainOptions): Hex => {
  if (labels != null && metadata != null) throw new Error('Pass either labels or metadata, not both');
  if (labels == null) return metadata ?? acp.metadata ?? '0x';
  if (labels.length !== acp.handles.length) {
    throw new Error(`Cannot label a share of ${acp.handles.length} handles with ${labels.length} labels`);
  }
  return encodeShareMetadata(labels, { issuer: acp.issuer, appKey });
};

/**
 * Post a signed sharing ACP to the on-chain share registry for its recipient
 * to discover and import — the on-chain alternative to `export()` — optionally
 * with the labels of its handles.
 */
const shareOnChain = async (
  acp: ACP,
  walletClient: WalletClientWithAccount,
  registry: Hex,
  options: ShareOnChainOptions = {}
): Promise<{ txHash: Hex; shareId: Hex }> => {
  if (acp.type !== 'sharing') {
    throw new Error(`Cannot share a '${acp.type}' ACP on-chain — only 'sharing' ACPs are shareable.`);
  }
  if (acp.issuerSignature === '0x') {
    throw new Error('Cannot share an unsigned sharing ACP — sign it first.');
  }
  if (walletClient.account.address.toLowerCase() !== acp.issuer.toLowerCase()) {
    throw new Error('Only the ACP issuer can share it on-chain');
  }
  const metadata = metadataOf(acp, options);

  const txHash = await walletClient.writeContract({
    address: registry,
    abi: ACP_SHARE_REGISTRY_ABI,
    functionName: 'share',
    args: [toChainShare(acp), metadata],
    account: walletClient.account,
    chain: walletClient.chain ?? null,
  });

  return { txHash, shareId: computeShareId(acp) };
};

const toIncomingShare = ({ shareId, share: s, metadata }: PostedShare): IncomingShare => ({
  shareId,
  issuer: s.issuer,
  expiration: Number(s.expiration),
  recipient: s.recipient,
  revokerData: Number(s.revokerData),
  revokerContract: s.revokerContract,
  scope: Number(s.scope),
  contracts: [...s.contracts],
  handles: [...s.handles],
  issuerSignature: s.issuerSignature,
  metadata,
  ...(appKeyOf(metadata, s.handles) && { appKey: appKeyOf(metadata, s.handles) }),
});

/** The app key of a posted share; undefined when it has none, or its metadata does not decode. */
const appKeyOf = (metadata: Hex, handles: readonly Hex[]): Hex | undefined => {
  try {
    return decodeShareAppKey(metadata, handles);
  } catch {
    return undefined;
  }
};

/**
 * All importable shares addressed to `recipient` (unexpired, not revoked): the headers from
 * `sharesFor`, then each share's `Shared` event from the block its header names (one
 * single-block `getLogs` per block). A share whose event the node cannot serve yet is left out
 * and turns up on a later read; it never fails the others (`readSharesFor` lists it as
 * unreadable). Given an `appKey`, only the shares posted with that key.
 */
const getIncomingShares = async (
  publicClient: PublicClient,
  registry: Hex,
  recipient: Hex,
  { appKey }: { appKey?: Hex } = {}
): Promise<IncomingShare[]> => {
  const shares = (await readSharesFor(publicClient, registry, recipient)).posted.map(toIncomingShare);
  return appKey == null ? shares : shares.filter((share) => share.appKey === appKey);
};

/** One share by id, as posted; null when unknown or removed. Expired or revoked shares are returned as is. */
const getShareFromChain = async (
  publicClient: PublicClient,
  registry: Hex,
  shareId: Hex
): Promise<IncomingShare | null> => {
  const posted = await readShare(publicClient, registry, shareId);
  return posted && toIncomingShare(posted);
};

/**
 * Import a share read from the registry: fills the recipient's sealing key,
 * signs, stores and (unless `activate: false`) activates — the on-chain
 * counterpart of importing an exported JSON blob. Its metadata is kept on the
 * recipient acp, as with an import of exported JSON. The share stays on-chain
 * until dismissed.
 */
const importFromChain = async (
  share: IncomingShare,
  publicClient: PublicClient,
  walletClient: WalletClientWithAccount,
  importOptions: ImportSharedOptions = {}
): Promise<RecipientACP> => {
  const { shareId: _shareId, appKey: _appKey, ...options } = share;
  return importShared({ ...options, type: 'sharing' }, publicClient, walletClient, importOptions);
};

/** Remove a share from the registry (issuer retracts / recipient dismisses). */
const removeShareOnChain = async (shareId: Hex, walletClient: WalletClientWithAccount, registry: Hex): Promise<Hex> => {
  return walletClient.writeContract({
    address: registry,
    abi: ACP_SHARE_REGISTRY_ABI,
    functionName: 'removeShare',
    args: [shareId],
    account: walletClient.account,
    chain: walletClient.chain ?? null,
  });
};

// REMOVE

const removeACP = async (chainId: number, account: string, hash: string): Promise<void> =>
  acpStore.removeACP(chainId, account, hash);

const removeActiveACP = async (chainId: number, account: string): Promise<void> =>
  acpStore.removeActiveACPHash(chainId, account);

// EXPORT

export const acps = {
  getSnapshot: acpStore.store.getState,
  subscribe: acpStore.store.subscribe,

  createSelf,
  createSharing,
  importShared,

  getOrCreateSelfACP,
  getOrCreateSharingACP,
  getLatestBlockTimestamp,

  getHash,
  export: exportShared,
  serialize,
  deserialize,

  getACP,
  getACPs,
  getActiveACP,
  getActiveACPHash,
  removeACP,
  selectActiveACP,
  removeActiveACP,

  revokeACP,
  revokeAllACPs,
  isACPRevoked,
  checkAccess,

  shareOnChain,
  getIncomingShares,
  getShareFromChain,
  importFromChain,
  removeShareOnChain,
  computeShareId,

  applyACPDefaultsFromChain,
  getAclServedAddresses,
  clearAclServedAddresses,
};

/** @deprecated renamed — use `acp` (public terminology: acp -> ACP) */
export const acp = acps;

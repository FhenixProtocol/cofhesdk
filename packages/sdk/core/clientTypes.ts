// TODO: Extract client types to its own file, keep this one as primitives
import type { CallArgsProofAllowed } from '../abi/proofArg.js';
import { type ContractFunctionName, type Hex, type PublicClient, type WalletClient } from 'viem';
import { type CofheConfig } from './config.js';
import { type DecryptForViewBuilder } from './decrypt/decryptForViewBuilder.js';
import { type DecryptForTxBuilderUnset } from './decrypt/decryptForTxBuilder.js';
import {
  type EncryptInputsBuilder,
  type EncryptInputsBuilderUnset,
  type EncryptCallArgs,
} from './encrypt/encryptInputsBuilder.js';
import type { Abi } from 'abitype';
import type { CofheInputArgs } from '../abi/encryptedInputs.js';
import { type ProvingParams } from './encrypt/provingPaths.js';
import { type ZkBuilderAndCrsGenerator, type ProvingWorker } from './encrypt/zkPackProveVerify.js';
import { type FheKeyDeserializer } from './fetchKeys.js';
import { acps, type ImportSharedOptions, type ShareOnChainOptions } from './acps.js';
import type { EncryptableItem, FheTypes, FheTypeValue, FheTypeValueUtypeMap, TfheInitializer } from './types.js';
import type { WalletClientWithAccount } from './utils.js';
import type { ACPUtils } from 'acps/acp.js';
import type {
  ACPAccessStatus,
  CreateSelfACPOptions,
  ACP,
  CreateSharingACPOptions,
  ImportSharedACPOptions,
  SharingACP,
  RecipientACP,
  SelfACP,
  IncomingShare,
  LabelledShare,
} from 'acps/types.js';
import type { ShareLabelCheck, ShareLabelVerifyMode } from 'acps/share-metadata/verify.js';

// CLIENT

export type CofheClient<TConfig extends CofheConfig = CofheConfig> = {
  // --- state access ---
  getSnapshot(): CofheClientConnectionState;
  subscribe(listener: Listener): () => void;

  // --- convenience flags (read-only) ---
  readonly connection: CofheClientConnectionState;
  readonly connected: boolean;
  readonly connecting: boolean;

  // --- config & platform-specific ---
  readonly config: TConfig;

  /**
   * Connects the client to a chain and an account. The SDK signs and sends as `walletClient.account`,
   * so the wallet client must be created with `account` set; `connect` throws `WALLET_CLIENT_ACCOUNT_MISSING` otherwise.
   */
  connect(publicClient: PublicClient, walletClient: WalletClient): Promise<void>;
  /**
   * Clears the current connection state (account/chainId/clients) and marks the client as disconnected.
   *
   * This does not delete persisted acps or stored FHE keys; it only resets the in-memory connection.
   */
  disconnect(): void;
  /**
   * Encrypts the arguments of a contract call: the way to send encrypted inputs to a contract. Start
   * here; `encryptInputs` is the lower level for the cases this refuses.
   *
   * Pass the call (the contract, the ABI, the function name) and `args`, a function that takes the
   * proof and returns every argument: a plain value for each encrypted input, and the proof in the
   * `bytes` parameter right after them. The SDK finds the encrypted parameters in the ABI, encrypts
   * them, and returns the arguments ready to send: the same list, with a hash in place of each
   * encrypted value and the signature in place of the proof.
   *
   * `abi` must be the JSON ABI from the compiler's output: its `internalType` fields mark the encrypted
   * parameters.
   *
   * The called contract is taken as the consuming contract. If another contract calls `FHE.asEuint*`
   * with these inputs, name it with `.setConsumingContract(...)`.
   *
   * @example
   * const args = await client
   *   .encryptCallArgs({ address, abi, functionName: 'add', args: (proof) => [100n, 42n, proof] })
   *   .execute();
   * await walletClient.writeContract({ address, abi, functionName: 'add', args });
   *
   * @throws {CofheError} `INVALID_ARGUMENT` when the function has no encrypted parameters in the ABI,
   * its layout is not the expected one, the proof is not in the `bytes` parameter right after the
   * encrypted inputs, there is nothing to encrypt, or a value does not fit its type. Otherwise as
   * `encryptInputs`.
   */
  encryptCallArgs<
    const TAbi extends Abi | readonly unknown[],
    TFunctionName extends ContractFunctionName<TAbi, 'nonpayable' | 'payable'>,
    const TArgs extends CallArgsProofAllowed<TAbi, TFunctionName>,
  >(
    call: EncryptCallArgs<TAbi, TFunctionName, TArgs>
  ): EncryptInputsBuilder<EncryptableItem[], CofheInputArgs<TAbi, TFunctionName>>;
  /**
   * Not the usual way to call a contract: use `encryptCallArgs` for that. This is the lower level under
   * it, where you choose the type of each value and place the results yourself. Use it when
   * `encryptCallArgs` refuses the function, when you need the hashes themselves, or when you do not have
   * the compiler's ABI.
   *
   * Encrypts values so a contract can take them as `externalEuint*` / `externalEbool` /
   * `externalEaddress` arguments. Returns a builder; `.execute()` resolves to one hash per input, in
   * input order, followed by the single signature that covers the whole batch.
   *
   * `.execute()` is only available after `.setConsumingContract(address)`: the contract that will
   * call `FHE.asEuint*` with the result. The signature is bound to it: the hashes are rejected by
   * any other contract.
   *
   * @example
   * ```ts
   * // settle(externalEuint64 amount, address to, bytes signature): a plain parameter sits between the
   * // encrypted input and its signature, a layout `encryptCallArgs` refuses.
   * const [amount, signature] = await client
   *   .encryptInputs([Encryptable.uint64(100n)])
   *   .setConsumingContract(address)
   *   .execute();
   * await walletClient.writeContract({ address, abi, functionName: 'settle', args: [amount, to, signature] });
   * ```
   *
   * @throws {CofheError} `ACCOUNT_UNINITIALIZED` or `CHAIN_ID_UNINITIALIZED` before `connect`,
   * `INVALID_ARGUMENT` for a value that does not fit its type, `ZK_VERIFY_FAILED` when the verifier
   * rejects the proof. `error.hint` names the fix.
   */
  encryptInputs<T extends EncryptableItem[]>(inputs: [...T]): EncryptInputsBuilderUnset<[...T]>;
  /**
   * @deprecated Use `decryptForView` instead. Kept for backward compatibility.
   */
  decryptHandle<U extends FheTypes>(ctHash: bigint | string, utype: U): DecryptForViewBuilder<U>;
  /**
   * Decrypts an encrypted value for display. The plaintext comes back to this client only;
   * nothing is published on chain. Returns a builder; `.execute()` resolves to a `boolean` for
   * `bool`, a checksummed address `string` for `address`, and a `bigint` for the uint types.
   *
   * Needs an ACP that covers the handle. By default the active ACP of the connected account is
   * used; create one with `client.acp.getOrCreateSelfACP()`.
   *
   * @param ctHash - The handle of the encrypted value, as read from the contract (`euint64` etc.).
   * @param utype - The FHE type of the handle: `'uint64'` or `FheTypes.Uint64`. It must match the
   * Solidity type the contract stores.
   *
   * @example
   * ```ts
   * await client.acp.getOrCreateSelfACP();
   * const handle = await publicClient.readContract({ address, abi, functionName: 'balanceOf', args: [account] });
   * const balance = await client.decryptForView(handle, 'uint64').execute(); // bigint
   * ```
   *
   * @throws {CofheError} `ACP_NOT_FOUND` without an ACP, `ACP_DENIED` when the ACP does not cover
   * the handle, `CT_NOT_FOUND` for an unknown handle. `error.hint` names the fix.
   */
  decryptForView<V extends FheTypeValue>(
    ctHash: bigint | string,
    utype: V
  ): DecryptForViewBuilder<FheTypeValueUtypeMap<V>>;
  decryptForView<U extends FheTypes>(ctHash: bigint | string, utype: U): DecryptForViewBuilder<U>;
  /**
   * Decrypts an encrypted value together with a Threshold Network signature, so a contract can
   * verify the plaintext when you publish it in a transaction (`FHE.publishDecryptResult`).
   *
   * Returns a builder. `.execute()` is only available after choosing who is allowed to decrypt:
   * - `.withoutACP()`: the handle is publicly decryptable (`FHE.allowPublic` / global allowance).
   * - `.withACP()`: use the active ACP of the connected account.
   * - `.withACP(acp)`: an `ACP`, or the hash of a stored one.
   *
   * @example
   * ```ts
   * const { decryptedValue, signature } = await client.decryptForTx(handle).withoutACP().execute();
   * await walletClient.writeContract({ address, abi, functionName: 'reveal', args: [handle, decryptedValue, signature] });
   * ```
   *
   * @throws {CofheError} `NOT_PUBLICLY_ALLOWED` for `.withoutACP()` on a handle that is not public,
   * `ACP_NOT_FOUND` / `ACP_DENIED` for an ACP that is missing or does not cover the handle.
   */
  decryptForTx(ctHash: bigint | string): DecryptForTxBuilderUnset;
  /**
   * Checks a `decryptForTx` result against the chain, the way a contract would. Resolves to
   * `false` for a signature the `TaskManager` would reject.
   *
   * @param handle - The handle that was decrypted (`DecryptForTxResult.ctHash`).
   * @param cleartext - `DecryptForTxResult.decryptedValue`.
   * @param signature - `DecryptForTxResult.signature`.
   */
  verifyDecryptResult(handle: bigint | string, cleartext: bigint, signature: Hex): Promise<boolean>;
  /** ACP (Access Control Permission) management — create, share, revoke, select. */
  acp: CofheClientACPs;
};

export type CofheClientConnectionState = {
  connected: boolean;
  connecting: boolean;
  connectError: unknown | undefined;
  chainId: number | undefined;
  account: `0x${string}` | undefined;
  publicClient: PublicClient | undefined;
  /** Always has `account` set: `connect` rejects a wallet client without one. */
  walletClient: WalletClientWithAccount | undefined;
};

type Listener = (snapshot: CofheClientConnectionState) => void;

export type CofheClientACPsClients = {
  publicClient: PublicClient;
  walletClient: WalletClient;
};

/**
 * Options for `importShared`. `activate: false` stores the imported acp without making it the active
 * one (default `true`). `name` names it (default "Shared by 0x1234…abcd"). Clients default to the
 * connected ones; pass both to override.
 */
export type CofheClientImportSharedOptions = ImportSharedOptions &
  (CofheClientACPsClients | { publicClient?: undefined; walletClient?: undefined });

export type CofheClientACPs = {
  getSnapshot: typeof acps.getSnapshot;
  subscribe: typeof acps.subscribe;

  // Creation methods (require connection, no params)
  createSelf: (options: CreateSelfACPOptions, clients?: CofheClientACPsClients) => Promise<SelfACP>;
  createSharing: (options: CreateSharingACPOptions, clients?: CofheClientACPsClients) => Promise<SharingACP>;
  importShared: (
    options: ImportSharedACPOptions | string,
    importOptions?: CofheClientImportSharedOptions
  ) => Promise<RecipientACP>;

  // Retrieval methods (chainId/account optional)
  getACP: (hash: string, chainId?: number, account?: string) => ACP | undefined;
  getACPs: (chainId?: number, account?: string) => Record<string, ACP>;
  getActiveACP: (chainId?: number, account?: string) => ACP | undefined;
  getActiveACPHash: (chainId?: number, account?: string) => string | undefined;

  // Get or create methods (get active or create new, chainId/account optional)
  getOrCreateSelfACP: (chainId?: number, account?: string, options?: CreateSelfACPOptions) => Promise<ACP>;
  getOrCreateSharingACP: (options: CreateSharingACPOptions, chainId?: number, account?: string) => Promise<ACP>;

  // Mutation methods (chainId/account optional)
  selectActiveACP: (hash: string, chainId?: number, account?: string) => void;
  removeACP: (hash: string, chainId?: number, account?: string) => void;
  removeActiveACP: (chainId?: number, account?: string) => void;

  // Revocation (on-chain, require connection)
  revokeACP: (acp: ACP) => Promise<`0x${string}`>;
  revokeAllACPs: (revokerContract?: `0x${string}`) => Promise<`0x${string}`>;
  isACPRevoked: (acp: ACP) => Promise<boolean>;
  /**
   * The ACP on-chain status as a value instead of a revert. Without a handle: 'valid', or
   * 'expired' / 'revoked' / an invalid signature. With a handle, a valid ACP reports
   * 'allowed', 'out-of-scope' or 'issuer-not-allowed'. For the issuer copy of a share (type
   * 'sharing', no recipient signature yet) the handle-less check covers expiry and revocation only.
   */
  checkAccess: (acp: ACP, handle?: bigint | `0x${string}`) => Promise<ACPAccessStatus>;

  /**
   * Post a signed sharing ACP to the on-chain share registry (ACL-served, or config `acp.sharingRegistry`),
   * optionally with the labels of its handles (`options.labels`, one per handle) or an encoded blob.
   */
  shareOnChain: (acp: ACP, options?: ShareOnChainOptions) => Promise<{ txHash: `0x${string}`; shareId: `0x${string}` }>;
  /** Importable shares addressed to the connected account (unexpired, not revoked), with their metadata. */
  getIncomingShares: () => Promise<IncomingShare[]>;
  /** One share by id, as posted; null when unknown or removed. */
  getShareFromChain: (shareId: `0x${string}`) => Promise<IncomingShare | null>;
  /**
   * Check a share's labels against the chain, index for index with its handles, as far as
   * `verify` says (default 'all'). Takes a share read from the registry or an acp imported from
   * exported JSON (or the issuer's sharing acp). Null for a share without metadata. Throws on a
   * malformed blob.
   */
  verifyShareLabels: (
    share: LabelledShare,
    options?: { verify?: ShareLabelVerifyMode }
  ) => Promise<ShareLabelCheck[] | null>;
  /** Import a share read from the registry: sign as recipient, store and (unless `activate: false`) activate. */
  importFromChain: (share: IncomingShare, options?: ImportSharedOptions) => Promise<RecipientACP>;
  /** Recipient-side: remove a share from the registry (after import, or to decline). */
  dismissShare: (shareId: `0x${string}`) => Promise<`0x${string}`>;
  /** Issuer-side: retract a pending share from the registry. */
  cancelShare: (shareId: `0x${string}`) => Promise<`0x${string}`>;

  // Utils
  getHash: typeof ACPUtils.getHash;
  export: typeof ACPUtils.export;
  serialize: typeof ACPUtils.serialize;
  deserialize: typeof ACPUtils.deserialize;
};

/**
 * What a platform (web, node) builds a client from. Internal: apps use the platform's
 * `createCofheClient`, which fills this in.
 */
export type CofheClientParams<TConfig extends CofheConfig> = {
  config: TConfig;
  /** The platform's ways to make a ZK proof. See {@link ProvingParams}. */
  proving: ProvingParams;
};

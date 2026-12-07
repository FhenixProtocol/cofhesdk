import { type UseQueryOptions } from '@tanstack/react-query';
import type { Address, ContractFunctionArgs, ContractFunctionName, Narrow } from 'viem';
import { useCofheEffectiveACP, type CofheACPInput } from './useCofheACPScope';
import { useInternalQueries } from '../providers/index';
import { type Abi, type CofheReturnType } from '@cofhe/abi';
import {
  createCofheReadContractQueryOptions,
  getEnabledForCofheReadContract,
  useCofheReadTarget,
  type CofheReadChainParams,
  type UseCofheReadContractQueryOptions,
} from './useCofheReadContract';

export type CofheReadContractsContract = {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
};

/**
 * One `contracts` entry, checked against its own `abi`: a literal `functionName` must be one of
 * the ABI's view/pure functions and `args` must match that function's inputs — or, as on
 * `useCofheReadContract`, be `undefined` while they are not known yet (`args: account ? [account]
 * : undefined`, with the batch gated by `enabled`). A `functionName` widened to `string` (a `.map`
 * without `as const`) is accepted as-is, unchecked, like an entry whose `abi` is not literal — the
 * result is `unknown` in both cases (`CofheReadContractsEntryResult`).
 */
export type CofheReadContractsEntry<contract> = contract extends { abi: infer abi extends Abi }
  ? contract extends { functionName: infer functionName extends ContractFunctionName<abi, 'pure' | 'view'> }
    ? {
        address: Address;
        abi: abi;
        functionName: functionName;
        args?: ContractFunctionArgs<abi, 'pure' | 'view', functionName> | undefined;
      }
    : contract extends { functionName: infer functionName extends string }
      ? string extends functionName
        ? { address: Address; abi: abi; functionName: string; args?: readonly unknown[] | undefined }
        : {
            address: Address;
            abi: abi;
            functionName: ContractFunctionName<abi, 'pure' | 'view'>;
            args?: readonly unknown[] | undefined;
          }
      : CofheReadContractsContract
  : CofheReadContractsContract;

/**
 * The `contracts` parameter for a given (narrowed) array type: the same walk as viem's
 * `MulticallContracts` — a literal tuple entry by entry, a homogeneous list element-wise, anything
 * looser as-is — with `CofheReadContractsEntry`'s optional `args` instead of viem's mandatory ones.
 */
export type CofheReadContractsEntries<contracts extends readonly unknown[]> = contracts extends readonly []
  ? readonly []
  : contracts extends readonly [infer contract, ...infer rest]
    ? readonly [CofheReadContractsEntry<contract>, ...CofheReadContractsEntries<[...rest]>]
    : readonly unknown[] extends contracts
      ? contracts
      : contracts extends readonly (infer contract)[]
        ? readonly CofheReadContractsEntry<contract>[]
        : readonly CofheReadContractsContract[];

/**
 * What one `contracts` entry came back with, at its index in `useCofheReadContracts(...).data`.
 * Branch on `status`: `'success'` has the entry's decoded `result`, `'failure'` has the `error`.
 * An entry that is still loading has no response yet: its index in `data` is `undefined`.
 * The shape follows similar packages, so it reads the same as their multi-read results.
 */
export type CofheReadContractsResponse<TResult = unknown> =
  | { status: 'success'; result: TResult; error?: undefined }
  | { status: 'failure'; error: Error; result?: undefined };

/** @deprecated Use `CofheReadContractsResponse`. */
export type CofheReadContractsItem<TResult = unknown> = CofheReadContractsResponse<TResult>;

/**
 * The decoded result of one `contracts` entry: what `useCofheReadContract` returns for the same
 * read, encrypted outputs included — an `euint64` output is the encrypted value `{ ctHash, utype }`,
 * not a bigint. `unknown` when the entry is not literal enough to tell: an `abi` typed as plain
 * `Abi`, or a `functionName` widened to `string` (a `.map` without `as const`) — never a guess
 * across the ABI's functions, same rule as viem's multicall.
 */
export type CofheReadContractsEntryResult<contract> = contract extends { abi: infer abi extends Abi }
  ? contract extends { functionName: infer functionName extends ContractFunctionName<abi, 'pure' | 'view'> }
    ? contract extends { args: infer args extends readonly unknown[] }
      ? CofheReturnType<abi, functionName, args>
      : CofheReturnType<abi, functionName>
    : unknown
  : unknown;

/**
 * `data` for a `contracts` array: one `CofheReadContractsResponse` per entry, in input order, each typed by its own entry.
 * A literal tuple maps index by index; a homogeneous list (`tokens.map(...)`, with a literal
 * `functionName`) maps to an array of that entry's response; anything looser keeps `unknown` results.
 * The walk mirrors viem's `MulticallResults`, with the SDK's encrypted-aware return type per entry.
 */
export type CofheReadContractsData<
  contracts extends readonly unknown[],
  result extends unknown[] = [],
> = contracts extends readonly []
  ? result
  : contracts extends readonly [infer contract, ...infer rest]
    ? CofheReadContractsData<
        [...rest],
        [...result, CofheReadContractsResponse<CofheReadContractsEntryResult<contract>> | undefined]
      >
    : readonly unknown[] extends contracts
      ? (CofheReadContractsResponse | undefined)[]
      : contracts extends readonly (infer contract)[]
        ? (CofheReadContractsResponse<CofheReadContractsEntryResult<contract>> | undefined)[]
        : (CofheReadContractsResponse | undefined)[];

export type UseCofheReadContractsQueryOptions = Omit<
  UseQueryOptions<unknown, Error>,
  'queryKey' | 'queryFn' | 'select'
> & {
  enabled?: boolean;
};

export type UseCofheReadContractsReturnType<TContracts extends readonly unknown[] = readonly unknown[]> = {
  /**
   * One `CofheReadContractsResponse` per contract entry, in input order, typed by its entry (see `CofheReadContractsData`).
   * An index is `undefined` while that read has not resolved yet — entries settle independently, so
   * a partially-resolved array is normal. The whole array is `undefined` when the hook is disabled or
   * `contracts` is empty.
   */
  data: CofheReadContractsData<Narrow<TContracts>> | undefined;
  /** True while any entry is doing its initial load. */
  isLoading: boolean;
  /** True while any entry is fetching (initial load or refetch). */
  isFetching: boolean;
  /** True once every entry has resolved successfully. */
  isSuccess: boolean;
  /** True when any entry failed — regardless of `allowFailure`, which only shapes `error`. */
  isError: boolean;
  /**
   * `null` unless `allowFailure` is `false` and at least one entry failed — then the first failure,
   * mirroring viem's multicall throw-on-failure semantics. With `allowFailure: true` (the default)
   * failures stay per-entry in `data[i].error`.
   */
  error: Error | null;
  /** Refetches every entry. */
  refetch: () => Promise<void>;
  /** True when `requiresACP` is set and there is no valid active ACP (all reads are gated off). */
  disabledDueToMissingValidACP: boolean;
  /** True when the batch is pinned to a `chainId` the client able to serve it is not on (see `CofheReadChainParams`). */
  disabledDueToWrongChain: boolean;
};

/** @deprecated Use `UseCofheReadContractsReturnType`. */
export type UseCofheReadContractsResult<TContracts extends readonly unknown[] = readonly unknown[]> =
  UseCofheReadContractsReturnType<TContracts>;

/** What `useCofheReadContracts` takes: the list of reads, their ACP gating, and the chain and client. */
export type UseCofheReadContractsParameters<
  TContracts extends readonly unknown[] = readonly CofheReadContractsContract[],
> = {
  contracts?: CofheReadContractsEntries<Narrow<TContracts>>;
  /**
   * Kept for API compatibility with the multicall-based implementation; only `allowFailure` is
   * honored (see `UseCofheReadContractsReturnType.error`). Other multicall options are obsolete —
   * the reads are individual calls now.
   */
  multicallOptions?: { allowFailure?: boolean; [key: string]: unknown };
  /** Gate every read on a valid ACP (see `acp`), like `useCofheReadContract`. Defaults to `false`. */
  requiresACP?: boolean;
  /**
   * Gate on this ACP (or the hash of a stored one) instead of the enclosing `<CofheACPScope>` or
   * the active ACP. The active ACP is not changed.
   */
  acp?: CofheACPInput;
} & CofheReadChainParams;

/**
 * Plural companion of `useCofheReadContract`: a DYNAMIC-length list of reads in one hook call —
 * the shape a fixed set of per-value hooks cannot express (one read per token-list entry, one per
 * order id, …).
 *
 * Each entry runs as its own query with the exact `useCofheReadContract` query key, so everything
 * built on those keys applies per entry with no extra wiring:
 * - a `useCofheWriteContract({ invalidates: [{ address, functionName }] })` target refreshes the
 *   matching entries here just like the singular reads;
 * - the refetch an invalidation triggers is block-aware — it waits until the serving RPC node
 *   knows the mined block before trusting its state;
 * - cache entries are shared with any `useCofheReadContract` of the same read.
 *
 * With a batching transport the entries still coalesce into a single JSON-RPC request; unlike the
 * previous multicall implementation this needs no multicall3 deployment on the chain.
 *
 * Typing: `contracts` is a const generic checked entry by entry against its own `abi`
 * (`CofheReadContractsEntries` over `Narrow<…>` — the shape viem's `multicall` and wagmi's
 * `useReadContracts` use; `Narrow` is what carries the literals through inference), and
 * `data[i].result` is typed per entry (`CofheReadContractsData`). Entries built in a `.map` keep
 * their types when the `functionName` stays literal (`functionName: 'balanceOf' as const`); a
 * looser shape still works and falls back to `unknown` results.
 *
 * Chain and client: `chainId` / `publicClient` work exactly as on `useCofheReadContract`, for the
 * whole batch.
 */
export function useCofheReadContracts<
  const TContracts extends readonly unknown[] = readonly CofheReadContractsContract[],
>(
  params: UseCofheReadContractsParameters<TContracts>,
  queryOptions?: UseCofheReadContractsQueryOptions
): UseCofheReadContractsReturnType<TContracts> {
  const { contracts, multicallOptions, requiresACP = false, acp } = params;
  const allowFailure = multicallOptions?.allowFailure ?? true;
  // The per-entry types live at the signature; the batch itself runs on the loose entry shape,
  // exactly as the singular hook's query builder does.
  const entries = (contracts ?? []) as readonly CofheReadContractsContract[];

  // The whole batch shares one chain and client — same semantics as the singular hook.
  const { publicClient, cofheChainId, disabledDueToWrongChain } = useCofheReadTarget(params);
  const gateACP = useCofheEffectiveACP({ acp, chainId: cofheChainId });

  const results = useInternalQueries({
    queries: entries.map((contract) =>
      createCofheReadContractQueryOptions({
        enabled: getEnabledForCofheReadContract({
          publicClient,
          address: contract.address,
          abi: contract.abi,
          functionName: contract.functionName,
          requiresACP,
          hasValidActiveACP: gateACP.isValid,
          userEnabled: queryOptions?.enabled,
        }),
        cofheChainId,
        address: contract.address,
        abi: contract.abi,
        functionName: contract.functionName,
        // Heterogeneous entries defeat per-entry generic inference; runtime behavior (block-aware
        // read + encrypted-return transformation) is identical to the singular hook.
        args: contract.args as never,
        requiresACP,
        activeACPHash: gateACP.acp?.hash,
        publicClient,
        queryOptions: queryOptions as UseCofheReadContractQueryOptions<Abi, never>,
      })
    ),
    combine: (queryResults) => {
      const responses = queryResults.map((query): CofheReadContractsResponse | undefined => {
        if (query.isSuccess) return { status: 'success', result: query.data };
        if (query.isError) return { status: 'failure', error: query.error };
        return undefined;
      });

      return {
        data: queryResults.length > 0 ? responses : undefined,
        isLoading: queryResults.some((query) => query.isLoading),
        isFetching: queryResults.some((query) => query.isFetching),
        isSuccess: queryResults.length > 0 && queryResults.every((query) => query.isSuccess),
        isError: queryResults.some((query) => query.isError),
        error: allowFailure ? null : queryResults.find((query) => query.isError)?.error ?? null,
        refetch: async () => {
          await Promise.all(queryResults.map((query) => query.refetch()));
        },
      };
    },
  });

  return {
    ...results,
    // `combine` assembles the responses on the loose shape; each `result` is what the singular query
    // for that entry decoded, which is exactly what `CofheReadContractsData` states per entry.
    data: results.data as CofheReadContractsData<Narrow<TContracts>> | undefined,
    disabledDueToMissingValidACP: requiresACP && !gateACP.isValid,
    disabledDueToWrongChain,
  };
}

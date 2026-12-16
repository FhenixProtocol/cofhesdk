import type { UseMutationOptions, UseMutationResult } from '@tanstack/react-query';
import {
  EncryptStep,
  type EncryptableItem,
  type EncryptStepCallbackContext,
  type HashPlusProofResult,
  isLastEncryptionStep,
} from '@cofhe/sdk';
import { assert } from 'ts-essentials';
import { useStepsState, type EncryptionStep, type StepsState } from './internal/useStepsState';
import { useInternalMutation } from '../providers/index.js';
import { useCofheContext } from '../providers/index.js';
export type EncryptableArray = readonly EncryptableItem[];
export type EncryptionOptions<T extends EncryptableItem | EncryptableArray> = {
  input?: T;
  account?: string;
  chainId?: number;
  securityZone?: number; // TODO: potential conflifct/ambiguity with createEncryptable arg - figure it out
  consumingContract?: string;
  onStepChange?: (step: EncryptStep, context?: EncryptStepCallbackContext) => void;
};

type StepConfig = { label: string; progress: number };
const STEP_CONFIG: Record<EncryptStep, StepConfig> = {
  initTfhe: {
    label: 'Initializing TFHE...',
    progress: 5,
  },
  fetchKeys: {
    label: 'Fetching FHE keys...',
    progress: 20,
  },
  pack: {
    label: 'Packing data...',
    progress: 40,
  },
  prove: {
    label: 'Generating proof...',
    progress: 70,
  },
  verify: {
    label: 'Verifying...',
    progress: 90,
  },
};

const DONE_STEP_CONFIG: StepConfig = {
  label: 'Encryption complete!',
  progress: 100,
};

export function getStepConfig(step: EncryptionStep) {
  if (isLastEncryptionStep(step.step) && step.context?.isEnd) return DONE_STEP_CONFIG;

  return STEP_CONFIG[step.step];
}
type EncryptInputsResult<T extends readonly EncryptableItem[]> = HashPlusProofResult<[...T]>;

/**
 * Overrides accepted by the higher-level hooks that already know their target contract
 * (e.g. `useCofheEncryptAndWriteContract`), where `consumingContract` is an optional override.
 */
export type EncryptInputsOptions = {
  account?: string;
  chainId?: number;
  securityZone?: number;
  consumingContract?: string;
  onStepChange?: (step: EncryptStep, context?: EncryptStepCallbackContext) => void;
};

export type UseCofheEncryptVariables<T extends readonly EncryptableItem[] = readonly EncryptableItem[]> = {
  items: T;
  /**
   * The contract that will consume the resulting hashes+signature. Required: the verifier binds
   * it into the signed digest, so a batch signed for one contract cannot be replayed into another.
   */
  consumingContract: string;
} & Omit<EncryptInputsOptions, 'consumingContract'>;

/**
 * Validates the batch-verified result: `inputs.length` hashes followed by one shared signature,
 * each a hex string starting with `0x`.
 */
function assertEncryptInputsResult<T extends readonly EncryptableItem[]>(
  inputs: T,
  encrypted: readonly `0x${string}`[]
): asserts encrypted is EncryptInputsResult<T> {
  const expectedLength = inputs.length + 1; // hashes + one trailing signature

  if (encrypted.length !== expectedLength) {
    throw new Error(`Encryption result length mismatch (expected ${expectedLength}, got ${encrypted.length})`);
  }

  for (let i = 0; i < encrypted.length; i++) {
    const value = encrypted[i];
    if (typeof value !== 'string' || !value.startsWith('0x')) {
      throw new Error(`Encryption result value at index ${i} must be a hex string starting with 0x`);
    }
  }
}

/** @deprecated Use `UseCofheEncryptVariables`. */
export type EncryptInputsVariables<T extends readonly EncryptableItem[] = readonly EncryptableItem[]> =
  UseCofheEncryptVariables<T>;

export type UseCofheEncryptParameters = Omit<
  UseMutationOptions<readonly `0x${string}`[], Error, UseCofheEncryptVariables, void>,
  'mutationFn'
>;
/** @deprecated Use `UseCofheEncryptParameters`. */
export type UseCofheEncryptOptions = UseCofheEncryptParameters;

export type UseCofheEncryptReturnType = UseMutationResult<
  readonly `0x${string}`[],
  Error,
  UseCofheEncryptVariables,
  void
> & {
  encryptInputsAsync: <const T extends readonly EncryptableItem[]>(
    variables: UseCofheEncryptVariables<T>
  ) => Promise<EncryptInputsResult<T>>;
  encryptInputs: (variables: UseCofheEncryptVariables) => void;
  isEncrypting: boolean;
  stepsState: StepsState;
};

/**
 * Low-level mutation hook: encrypt a list of EncryptableItems into a batch-verified result
 * (per-item hashes followed by one shared signature authenticating the whole batch).
 *
 */
export function useCofheEncrypt(options?: UseCofheEncryptParameters): UseCofheEncryptReturnType {
  const client = useCofheContext().client;
  const stepsState = useStepsState();
  const { onStep: handleStepStateChange, onSetKey: handleStepSetKey } = stepsState;

  const mutation = useInternalMutation<readonly `0x${string}`[], Error, UseCofheEncryptVariables, void>({
    ...options,
    mutationKey: options?.mutationKey ?? ['cofhe', 'encryptInputs'],
    mutationFn: async (variables) => {
      assert(client, 'CoFHE client not initialized');

      const key = crypto.randomUUID();
      handleStepSetKey(key);

      // SDK expects a mutable array type; copy preserves runtime value while satisfying typing.
      const mutableItems = Array.from(variables.items);

      // Committing to the consuming contract is what unlocks `execute()` on the builder.
      const builder = client.encryptInputs(mutableItems).setConsumingContract(variables.consumingContract);

      const combinedOnStepChange = (step: EncryptStep, context?: EncryptStepCallbackContext) => {
        handleStepStateChange(key, step, context);
        variables.onStepChange?.(step, context);
      };

      // Always set callback so we can track steps consistently.
      builder.onStep(combinedOnStepChange);

      if (variables.account) builder.setAccount(variables.account);
      // 0 is a real chain id / security zone — a truthy check would skip setChainId(0) /
      // setSecurityZone(0) and leave the builder unbound (item zones then win silently).
      if (variables.chainId != null) builder.setChainId(variables.chainId);
      if (variables.securityZone != null) builder.setSecurityZone(variables.securityZone);

      return builder.execute();
    },
  });

  return {
    ...mutation,
    encryptInputsAsync: async <const T extends readonly EncryptableItem[]>(variables: UseCofheEncryptVariables<T>) => {
      const result = await mutation.mutateAsync(variables);
      assertEncryptInputsResult(variables.items, result);
      return result;
    },
    encryptInputs: (variables) => mutation.mutate(variables),
    isEncrypting: mutation.isPending,
    stepsState,
  };
}

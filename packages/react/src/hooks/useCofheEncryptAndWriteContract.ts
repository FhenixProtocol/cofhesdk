import type { Abi, Chain, ContractFunctionArgs, ContractFunctionName, WriteContractReturnType } from 'viem';
import { type CofheInputArgsPreTransform, extractEncryptableValues, insertEncryptedValues } from '@cofhe/abi';
import type { EncryptableItem } from '@cofhe/sdk';
import { useCofheEncrypt, type EncryptInputsOptions, type UseCofheEncryptParameters } from './useCofheEncrypt';
import {
  useCofheWriteContract,
  type UseCofheWriteContractParameters,
  type WalletWriteContractParams,
} from './useCofheWriteContract';

type NoInferLocal<T> = [T][T extends any ? 0 : never];

type ConfidentialityAwareAbiArgs<TAbi extends Abi | readonly unknown[], TFunctionName extends string> = NoInferLocal<
  Exclude<CofheInputArgsPreTransform<TAbi, TFunctionName>, undefined>
>;

/**
 * The write handed on to `useCofheWriteContract` once the encryptable args are encrypted — the
 * same shape that hook accepts (`chain` and `account` optional, both from the connected wallet).
 */
type EncryptAndWriteParams<
  TAbi extends Abi,
  TFunctionName extends ContractFunctionName<TAbi, 'payable' | 'nonpayable'>,
  TChainOverride extends Chain | undefined,
> = WalletWriteContractParams<
  TAbi,
  TFunctionName,
  ContractFunctionArgs<TAbi, 'payable' | 'nonpayable', TFunctionName>,
  TChainOverride
>;

export async function _encryptAndWriteContract<
  const TAbi extends Abi,
  TFunctionName extends ContractFunctionName<TAbi, 'payable' | 'nonpayable'>,
  TChainOverride extends Chain | undefined = undefined,
>({
  params,
  args,
  encrypt,
  write,
}: {
  params: Omit<EncryptAndWriteParams<TAbi, TFunctionName, TChainOverride>, 'args' | 'functionName'> & {
    functionName: TFunctionName;
  };
  // Don't let args participate in inferring `TAbi`/`TFunctionName`.
  // Otherwise, an incorrect args shape can cause TS to widen TAbi to `readonly unknown[]`
  // (and then args become `unknown[]`, silently accepting anything).
  args: ConfidentialityAwareAbiArgs<TAbi, TFunctionName>;
  encrypt: (encryptableItems: EncryptableItem[]) => Promise<readonly `0x${string}`[]>;
  write: (writeParams: EncryptAndWriteParams<TAbi, TFunctionName, TChainOverride>) => Promise<WriteContractReturnType>;
}): Promise<WriteContractReturnType> {
  const transformer = constructEncryptAndTransform<TAbi, TFunctionName, TChainOverride>(
    params.abi,
    params.functionName,
    encrypt
  );
  const transformedArgs: EncryptAndWriteParams<TAbi, TFunctionName, TChainOverride>['args'] = await transformer(args);

  // You can’t fix that spot “purely” (no as … and no any) while keeping this wrapper fully-generic over TAbi/TFunctionName.
  // Reason: viem’s WriteContractParameters ultimately includes a conditional type that depends on:
  // readonly [] extends ContractFunctionArgs<TAbi, ..., TFunctionName>
  // Inside a generic function body, TypeScript must typecheck for all possible TAbi/TFunctionName, so it cannot prove which branch you’re in. That’s why it rejects constructing/passing newParams as WriteContractParameters<...> even when your runtime object is correct.
  const newParams = {
    ...params,
    args: transformedArgs,
  } as EncryptAndWriteParams<TAbi, TFunctionName, TChainOverride>;

  return write(newParams);
}

function constructEncryptAndTransform<
  TAbi extends Abi,
  TFunctionName extends ContractFunctionName<TAbi, 'payable' | 'nonpayable'>,
  TChainOverride extends Chain | undefined = undefined,
>(
  abi: TAbi,
  functionName: TFunctionName,
  encrypt: (encryptableItems: EncryptableItem[]) => Promise<readonly `0x${string}`[]>
): (
  mixedArgs: Exclude<CofheInputArgsPreTransform<TAbi, TFunctionName>, undefined>
) => Promise<EncryptAndWriteParams<TAbi, TFunctionName, TChainOverride>['args']> {
  // encrypts inputs that need to be encrypted and transform them
  return async (mixedArgs) => {
    const extracted = extractEncryptableValues(abi, functionName, mixedArgs);
    const encrypted = await encrypt(extracted);
    const merged = insertEncryptedValues(abi, functionName, mixedArgs, encrypted);

    // TODO: mismatch between CofheInputArgs<TAbi, TFunctionName> and WriteContractParameters<...>['args'] types
    return merged as EncryptAndWriteParams<TAbi, TFunctionName, TChainOverride>['args'];
  };
}

export function useCofheEncryptAndWriteContract<TExtraVars = unknown>({
  encrypingMutationOptions,
  writingMutationOptions,
}: {
  encrypingMutationOptions?: UseCofheEncryptParameters;
  writingMutationOptions?: UseCofheWriteContractParameters<TExtraVars>;
} = {}) {
  const encryption = useCofheEncrypt(encrypingMutationOptions);
  const write = useCofheWriteContract<TExtraVars>(writingMutationOptions);

  const encryptAndWrite = async <
    const TAbi extends Abi,
    TFunctionName extends ContractFunctionName<TAbi, 'payable' | 'nonpayable'>,
    TChainOverride extends Chain | undefined = undefined,
  >(args: {
    params: Omit<EncryptAndWriteParams<TAbi, TFunctionName, TChainOverride>, 'args' | 'functionName'> & {
      functionName: TFunctionName;
    };
    args: ConfidentialityAwareAbiArgs<TAbi, TFunctionName>;
    extras?: TExtraVars;
    encryptionOptions?: EncryptInputsOptions;
  }) =>
    _encryptAndWriteContract<TAbi, TFunctionName, TChainOverride>({
      ...args,
      encrypt: (encryptableItems) =>
        encryption.encryptInputsAsync({
          items: encryptableItems,
          ...(args.encryptionOptions ?? {}),
          // The target contract of this write is already known - default the consuming
          // contract to it so callers don't have to specify it twice. An explicit
          // `encryptionOptions.consumingContract` still wins.
          consumingContract: args.encryptionOptions?.consumingContract ?? args.params.address,
        }),
      write: (writeParams) => {
        const vars =
          'extras' in args ? { writeContractInput: writeParams, extras: args.extras as TExtraVars } : writeParams;

        return write.writeContractAsync<
          TAbi,
          TFunctionName,
          ContractFunctionArgs<TAbi, 'payable' | 'nonpayable', TFunctionName>,
          TChainOverride
        >(vars);
      },
    });

  return {
    encryptAndWrite,
    encryption,
    write,
  };
}

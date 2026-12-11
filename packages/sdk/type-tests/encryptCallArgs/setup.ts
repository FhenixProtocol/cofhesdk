import type { Account, Chain, Transport, WalletClient } from 'viem';
import type { CofheClient } from '../../core/clientTypes.js';
import type { TestABI } from '../../abi/test/TestABI.js';

// What every file in this folder starts from. The files are compiled by
// `pnpm -C packages/sdk check:types` and are not run: a case passes when its file compiles.
// `@ts-expect-error` marks a line the compiler must refuse, and the line it sits on is where the
// error has to appear.
//
//   everyFunction.test.ts          every function of the test contract, and what the caller is told
//   refusedAtFunctionName.test.ts  the function cannot be handled: use `client.encryptInputs`, or nothing to encrypt
//   refusedAtArgs.test.ts          the function is fine and the args are not: the proof, the values
//   accepted.test.ts               where inputs and proof may sit, the forms of an input, the result of `execute()`
//   notChecked.test.ts             what compiles and is left to the call, or to the contract
//   declaredArgs.test.ts           args written apart from the call, with `ArgsFromProof`
//   builder.test.ts                the builder that comes back

export type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
export type Assert<T extends true> = T;
export type Hex = `0x${string}`;

export declare const client: CofheClient;
export declare const walletClient: WalletClient<Transport, Chain, Account>;
export declare const abi: typeof TestABI;
export const address = '0x0000000000000000000000000000000000000001';
export const to = '0x0000000000000000000000000000000000000002';

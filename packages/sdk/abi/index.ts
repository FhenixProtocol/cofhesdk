// ABI-aware helpers: which parameters of a contract function are encrypted, and the argument and
// return types that follow from it. `@cofhe/abi` re-exports this entry.
export * from './encryptedInputs';
export * from './encryptedReturnTypes';
export * from './fhenixMap';
export type { Abi } from 'abitype';
export type { ContractReturnType } from './utils';
export { transformEncryptedReturnTypes } from './encryptedReturnTypes';

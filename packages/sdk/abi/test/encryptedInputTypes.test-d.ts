import { assertType, test } from 'vitest';
import { TestABI } from './TestABI';
import type { CofheInputArgs, CofheInputArgsPreTransform } from '../encryptedInputs';
import type { MaybeExtractArrayParameterType } from '../utils';
import type {
  ExternalAddressHash,
  ExternalBoolHash,
  ExternalUint128Hash,
  ExternalUint16Hash,
  ExternalUint32Hash,
  ExternalUint64Hash,
  ExternalUint8Hash,
} from '../../core/index';

const hash32 = null as unknown as ExternalUint32Hash;
const hash8 = null as unknown as ExternalUint8Hash;
const hash16 = null as unknown as ExternalUint16Hash;
const hash64 = null as unknown as ExternalUint64Hash;
const hash128 = null as unknown as ExternalUint128Hash;
const hashBool = null as unknown as ExternalBoolHash;
const hashAddress = null as unknown as ExternalAddressHash;
const signature = '0x1234567890abcdef' as const;

test('fnNoEncryptedInputs should have parameter type uint8', () => {
  assertType<CofheInputArgs<typeof TestABI, 'fnNoEncryptedInputs'>>([1]);
  assertType<CofheInputArgsPreTransform<typeof TestABI, 'fnNoEncryptedInputs'>>([1]);
});

test('fnEncryptedInput should have parameter type [externalEuint32, bytes]', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnEncryptedInput'>;
  assertType<args>([hash32, signature]);

  // Pre-transform args drop the trailing signature slot - only the raw value remains.
  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnEncryptedInput'>;
  assertType<preTransform>([1n]);
});

test('fnBlendedInputsIncludingEncryptedInput should have parameter type [uint256, externalEuint32, bytes]', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnBlendedInputsIncludingEncryptedInput'>;
  assertType<args>([1n, hash32, signature]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnBlendedInputsIncludingEncryptedInput'>;
  assertType<preTransform>([1n, 1n]);
});

test('fnAllEncryptedInputs should have parameter type externalEuint8/16/32/64/128/ebool/eaddress + bytes', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnAllEncryptedInputs'>;
  assertType<args>([hash8, hash16, hash32, hash64, hash128, hashBool, hashAddress, signature]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnAllEncryptedInputs'>;
  assertType<preTransform>([1n, 1n, 1n, 1n, 1n, true, '0x1234567890abcdef']);
});

test('fnStructContainsEncryptedInput should have parameter type [ContainsEncryptedInput, bytes]', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnStructContainsEncryptedInput'>;
  assertType<args>([{ value: 1n, encryptedInput: hash32 }, signature]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnStructContainsEncryptedInput'>;
  assertType<preTransform>([{ value: 1n, encryptedInput: 1n }]);
});

test('fnUnnamedTupleContainsEncryptedInput uses positional tuple types', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnUnnamedTupleContainsEncryptedInput'>;
  assertType<args>([[1n, hash32], signature]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnUnnamedTupleContainsEncryptedInput'>;
  assertType<preTransform>([[1n, 1n]]);
});

test('fnMixedNameTupleArrayContainsEncryptedInput stays positional when any component is unnamed', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnMixedNameTupleArrayContainsEncryptedInput'>;
  assertType<args>([[[1n, hash32]], signature]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnMixedNameTupleArrayContainsEncryptedInput'>;
  assertType<preTransform>([[[1n, 1n]]]);
});

test('fnStructArrayContainsEncryptedInput should have parameter type [ContainsEncryptedInput[], bytes]', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnStructArrayContainsEncryptedInput'>;
  assertType<args>([[{ value: 1n, encryptedInput: hash32 }], signature]);

  // The proof slot is dropped only if the struct array is seen to carry an encrypted input.
  // Before the fix the array's internalType short-circuited that check, and the signature
  // stayed in the pre-transform args - disagreeing with the runtime, which injects it.
  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnStructArrayContainsEncryptedInput'>;
  assertType<preTransform>([[{ value: 1n, encryptedInput: 1n }]]);
});

test('fnStructArrayFixedContainsEncryptedInput pins the fixed length on both sides', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnStructArrayFixedContainsEncryptedInput'>;
  assertType<args>([
    [
      { value: 1n, encryptedInput: hash32 },
      { value: 2n, encryptedInput: hash32 },
    ],
    signature,
  ]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnStructArrayFixedContainsEncryptedInput'>;
  assertType<preTransform>([
    [
      { value: 1n, encryptedInput: 1n },
      { value: 2n, encryptedInput: 2n },
    ],
  ]);
});

test('fnPlainStructArray keeps its signature-free shape', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnPlainStructArray'>;
  assertType<args>([[{ id: 1n, owner: '0xaaaa000000000000000000000000000000000001' }]]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnPlainStructArray'>;
  assertType<preTransform>([[{ id: 1n, owner: '0xaaaa000000000000000000000000000000000001' }]]);
});

test('fnArrayContainsEncryptedInput should have parameter type [externalEuint32[], bytes]', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnArrayContainsEncryptedInput'>;
  assertType<args>([[hash32], signature]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnArrayContainsEncryptedInput'>;
  assertType<preTransform>([[1n]]);
});

test('fnTupleContainsEncryptedInput should have parameter type [externalEuint32[2], bytes]', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnTupleContainsEncryptedInput'>;
  assertType<args>([[hash32, hash32], signature]);

  type preTransform = CofheInputArgsPreTransform<typeof TestABI, 'fnTupleContainsEncryptedInput'>;
  assertType<preTransform>([[1n, 1n]]);
});

test('extractArrayParameterType should return [externalEuint32, 2]', () => {
  type test = MaybeExtractArrayParameterType<'externalEuint32[2]'>;
  assertType<test>(['externalEuint32', '2']);

  type test2 = MaybeExtractArrayParameterType<'externalEuint32[]'>;
  assertType<test2>(['externalEuint32', '']);
});

test('fnProofNotLast drops the paired proof slot, keeping the trailing data arg', () => {
  type pre = CofheInputArgsPreTransform<typeof TestABI, 'fnProofNotLast'>;
  // (to, encryptedAmount, [inputProof dropped], data)
  assertType<pre>(['0x1234567890123456789012345678901234567890', 500n, '0xc0ffee']);
});

test('fnTwoHashesProofThenExtra drops the signature, not the trailing string', () => {
  type pre = CofheInputArgsPreTransform<typeof TestABI, 'fnTwoHashesProofThenExtra'>;
  // The third element must be `memo: string`. If the signature slot were still assumed to be
  // last, this would be the `bytes` signature and a plain string would not assign.
  assertType<pre>([100n, 3n, 'memo']);
  const memo: pre[2] = 'memo';
  assertType<string>(memo);
});

test('fnProofNotLast full args still include the proof slot', () => {
  type args = CofheInputArgs<typeof TestABI, 'fnProofNotLast'>;
  assertType<args>(['0x1234567890123456789012345678901234567890', hash64, signature, '0xc0ffee']);
});

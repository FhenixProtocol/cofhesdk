import { describe, it, expect } from 'vitest';
import { TestABI } from './TestABI';
import { extractEncryptableValues, insertEncryptedValues } from '../encryptedInputs';
import { Encryptable } from '../../core/index';
import type { Abi } from 'abitype';

// Encrypted values are now just hashes (0x-prefixed hex), plus one shared signature appended
// after all the hashes - the same shape EncryptInputsBuilder.execute() returns.
const createHash = (ctHash: bigint): `0x${string}` => ('0x' + ctHash.toString(16).padStart(64, '0')) as `0x${string}`;
const SIGNATURE = '0xdeadbeef' as `0x${string}`;

describe('extractEncryptableValues', () => {
  it('should extract nothing from function with no encrypted inputs', () => {
    const args = [42] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnNoEncryptedInputs', args);
    expect(extracted).toEqual([]);
  });

  it('should extract data from single encrypted input', () => {
    const args = [42n] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnEncryptedInput', args);
    expect(extracted).toEqual([Encryptable.uint32(42n)]);
  });

  it('should extract data from blended inputs (encrypted + non-encrypted)', () => {
    const args = [500n, 200n] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnBlendedInputsIncludingEncryptedInput', args);
    expect(extracted).toEqual([Encryptable.uint32(200n)]);
  });

  it('should extract data from all encrypted inputs', () => {
    const args = [1n, 2n, 3n, 4n, 5n, true, '0x1234567890123456789012345678901234567890'] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnAllEncryptedInputs', args);
    expect(extracted).toEqual([
      Encryptable.uint8(1n),
      Encryptable.uint16(2n),
      Encryptable.uint32(3n),
      Encryptable.uint64(4n),
      Encryptable.uint128(5n),
      Encryptable.bool(true),
      Encryptable.address('0x1234567890123456789012345678901234567890'),
    ]);
  });

  it('should extract data from struct containing encrypted input', () => {
    const args = [
      {
        value: 1000n,
        encryptedInput: 300n,
      },
    ] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnStructContainsEncryptedInput', args);
    expect(extracted).toEqual([Encryptable.uint32(300n)]);
  });

  it('should extract data from array of encrypted inputs', () => {
    const args = [[10n, 20n, 30n]] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnArrayContainsEncryptedInput', args);
    expect(extracted).toEqual([Encryptable.uint32(10n), Encryptable.uint32(20n), Encryptable.uint32(30n)]);
  });

  it('should extract data from fixed-size array (tuple) of encrypted inputs', () => {
    const args = [[40n, 50n]] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnTupleContainsEncryptedInput', args);
    expect(extracted).toEqual([Encryptable.uint32(40n), Encryptable.uint32(50n)]);
  });

  it('should handle string data values', () => {
    const addressValue = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
    const args = [1n, 2n, 3n, 4n, 5n, true, addressValue] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnAllEncryptedInputs', args);
    expect(extracted[6]).toEqual(Encryptable.address(addressValue));
  });
});

describe('insertEncryptedValues', () => {
  it('should insert nothing for function with no encrypted inputs', () => {
    const originalArgs = [42] as const;
    const encryptedValues: readonly `0x${string}`[] = [];
    const result = insertEncryptedValues(TestABI, 'fnNoEncryptedInputs', originalArgs, encryptedValues);
    expect(result).toEqual([42]);
  });

  it('should insert encrypted value for single encrypted input', () => {
    const originalArgs = [100n] as const;
    const encryptedValues = [createHash(999n), SIGNATURE];
    const result = insertEncryptedValues(TestABI, 'fnEncryptedInput', originalArgs, encryptedValues);
    expect(result).toEqual([createHash(999n), SIGNATURE]);
  });

  it('should insert encrypted value for blended inputs', () => {
    const originalArgs = [500n, 200n] as const;
    const encryptedValues = [createHash(888n), SIGNATURE];
    const result = insertEncryptedValues(
      TestABI,
      'fnBlendedInputsIncludingEncryptedInput',
      originalArgs,
      encryptedValues
    );
    expect(result).toEqual([500n, createHash(888n), SIGNATURE]);
  });

  it('should insert encrypted values for all encrypted inputs', () => {
    const originalArgs = [1n, 2n, 3n, 4n, 5n, true, '0x1234567890123456789012345678901234567890'] as const;
    const encryptedValues = [
      createHash(111n),
      createHash(222n),
      createHash(333n),
      createHash(444n),
      createHash(555n),
      createHash(666n),
      createHash(777n),
      SIGNATURE,
    ];
    const result = insertEncryptedValues(TestABI, 'fnAllEncryptedInputs', originalArgs, encryptedValues);
    expect(result).toEqual(encryptedValues);
  });

  it('should insert encrypted value in struct containing encrypted input', () => {
    const originalArgs = [
      {
        value: 1000n,
        encryptedInput: 300n,
      },
    ] as const;
    const encryptedValues = [createHash(777n), SIGNATURE];
    const result = insertEncryptedValues(TestABI, 'fnStructContainsEncryptedInput', originalArgs, encryptedValues);
    expect(result).toEqual([
      {
        value: 1000n,
        encryptedInput: createHash(777n),
      },
      SIGNATURE,
    ]);
  });

  it('should insert encrypted values in array of encrypted inputs', () => {
    const originalArgs = [[10n, 20n, 30n]] as const;
    const encryptedValues = [createHash(111n), createHash(222n), createHash(333n), SIGNATURE];
    const result = insertEncryptedValues(TestABI, 'fnArrayContainsEncryptedInput', originalArgs, encryptedValues);
    expect(result).toEqual([[createHash(111n), createHash(222n), createHash(333n)], SIGNATURE]);
  });

  it('should insert encrypted values in fixed-size array (tuple) of encrypted inputs', () => {
    const originalArgs = [[40n, 50n]] as const;
    const encryptedValues = [createHash(444n), createHash(555n), SIGNATURE];
    const result = insertEncryptedValues(TestABI, 'fnTupleContainsEncryptedInput', originalArgs, encryptedValues);
    expect(result).toEqual([[createHash(444n), createHash(555n)], SIGNATURE]);
  });
});

describe('extractEncryptableValues and insertEncryptedValues round-trip', () => {
  it('should round-trip single encrypted input', () => {
    const originalArgs = [100n] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnEncryptedInput', originalArgs);
    expect(extracted).toEqual([Encryptable.uint32(100n)]);
    const encrypted = [createHash(999n), SIGNATURE];
    const result = insertEncryptedValues(TestABI, 'fnEncryptedInput', originalArgs, encrypted);
    expect(result).toEqual(encrypted);
  });

  it('should round-trip blended inputs', () => {
    const originalArgs = [500n, 200n] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnBlendedInputsIncludingEncryptedInput', originalArgs);
    expect(extracted).toEqual([Encryptable.uint32(200n)]);
    const encrypted = [createHash(888n), SIGNATURE];
    const result = insertEncryptedValues(TestABI, 'fnBlendedInputsIncludingEncryptedInput', originalArgs, encrypted);
    expect(result).toEqual([500n, createHash(888n), SIGNATURE]);
  });

  it('should round-trip struct containing encrypted input', () => {
    const originalArgs = [
      {
        value: 1000n,
        encryptedInput: 300n,
      },
    ] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnStructContainsEncryptedInput', originalArgs);
    expect(extracted).toEqual([Encryptable.uint32(300n)]);
    const encrypted = [createHash(777n), SIGNATURE];
    const result = insertEncryptedValues(TestABI, 'fnStructContainsEncryptedInput', originalArgs, encrypted);
    expect(result).toEqual([
      {
        value: 1000n,
        encryptedInput: createHash(777n),
      },
      SIGNATURE,
    ]);
  });

  it('should round-trip array of encrypted inputs', () => {
    const originalArgs = [[10n, 20n]] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnArrayContainsEncryptedInput', originalArgs);
    expect(extracted).toEqual([Encryptable.uint32(10n), Encryptable.uint32(20n)]);
    const encrypted = [createHash(111n), createHash(222n), SIGNATURE];
    const result = insertEncryptedValues(TestABI, 'fnArrayContainsEncryptedInput', originalArgs, encrypted);
    expect(result).toEqual([[createHash(111n), createHash(222n)], SIGNATURE]);
  });

  it('should handle empty array of encrypted inputs', () => {
    const originalArgs = [[]] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnArrayContainsEncryptedInput', originalArgs);
    expect(extracted).toEqual([]);
    // No external inputs actually present (empty array), so no signature slot is expected either.
    const encrypted: readonly `0x${string}`[] = [];
    const result = insertEncryptedValues(TestABI, 'fnArrayContainsEncryptedInput', originalArgs, encrypted);
    expect(result).toEqual([[], undefined]);
  });
});

describe('unnamed tuple components', () => {
  it('should extract and insert a single unnamed tuple positionally', () => {
    const args = [[1000n, 300n]] as const;

    expect(extractEncryptableValues(TestABI, 'fnUnnamedTupleContainsEncryptedInput', args)).toEqual([
      Encryptable.uint32(300n),
    ]);
    expect(
      insertEncryptedValues(TestABI, 'fnUnnamedTupleContainsEncryptedInput', args, [createHash(1n), SIGNATURE])
    ).toEqual([[1000n, createHash(1n)], SIGNATURE]);
  });

  it('should use positional access for tuple arrays when any component is unnamed', () => {
    const args = [
      [
        [1000n, 300n],
        [2000n, 400n],
      ],
    ] as const;

    expect(extractEncryptableValues(TestABI, 'fnMixedNameTupleArrayContainsEncryptedInput', args)).toEqual([
      Encryptable.uint32(300n),
      Encryptable.uint32(400n),
    ]);
    expect(
      insertEncryptedValues(TestABI, 'fnMixedNameTupleArrayContainsEncryptedInput', args, [
        createHash(1n),
        createHash(2n),
        SIGNATURE,
      ])
    ).toEqual([
      [
        [1000n, createHash(1n)],
        [2000n, createHash(2n)],
      ],
      SIGNATURE,
    ]);
  });
});

describe('error handling', () => {
  it('should throw error for non-existent function', () => {
    const args = [42] as const;
    expect(() => {
      extractEncryptableValues(TestABI, 'nonExistentFunction' as any, args as any);
    }).toThrow('Function nonExistentFunction not found in ABI');
  });

  it('should throw error when inserting into non-existent function', () => {
    const args = [42] as const;
    const encrypted: readonly `0x${string}`[] = [];
    expect(() => {
      insertEncryptedValues(TestABI, 'nonExistentFunction' as any, args as any, encrypted);
    }).toThrow('Function nonExistentFunction not found in ABI');
  });
});

describe('signature slot follows the encrypted run, not the parameter list', () => {
  const ADDR = '0x1234567890123456789012345678901234567890' as const;

  it('extracts past a proof that is not the last parameter', () => {
    // (to, encryptedAmount, inputProof, data) - `data` sits after the signature slot
    const args = [ADDR, 500n, '0xc0ffee'] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnProofNotLast', args);
    expect(extracted).toEqual([Encryptable.uint64(500n)]);
  });

  it('inserts the signature into the paired slot and keeps later args in place', () => {
    const args = [ADDR, 500n, '0xc0ffee'] as const;
    const inserted = insertEncryptedValues(TestABI, 'fnProofNotLast', args, [createHash(1n), SIGNATURE]);
    expect(inserted).toEqual([ADDR, createHash(1n), SIGNATURE, '0xc0ffee']);
  });

  it('round-trips the ERC-7984 *AndCall shape', () => {
    const args = [ADDR, 500n, '0xc0ffee'] as const;
    const extracted = extractEncryptableValues(TestABI, 'fnProofNotLast', args);
    expect(extracted).toEqual([Encryptable.uint64(500n)]);
    const inserted = insertEncryptedValues(TestABI, 'fnProofNotLast', args, [createHash(7n), SIGNATURE]);
    expect(inserted).toEqual([ADDR, createHash(7n), SIGNATURE, '0xc0ffee']);
  });

  it('handles a contiguous run of two handles sharing one signature', () => {
    const args = [100n, 3n, 'memo'] as const;
    expect(extractEncryptableValues(TestABI, 'fnTwoHashesProofThenExtra', args)).toEqual([
      Encryptable.uint32(100n),
      Encryptable.uint32(3n),
    ]);
    const inserted = insertEncryptedValues(TestABI, 'fnTwoHashesProofThenExtra', args, [
      createHash(1n),
      createHash(2n),
      SIGNATURE,
    ]);
    expect(inserted).toEqual([createHash(1n), createHash(2n), SIGNATURE, 'memo']);
  });

  it('rejects encrypted inputs at non-adjacent positions', () => {
    // Deliberately malformed ABI: the pre-transform type cannot describe it, so cast and assert
    // that the runtime rejects it rather than silently mis-pairing.
    const badArgs = [1n, ADDR, 2n] as unknown as Parameters<
      typeof extractEncryptableValues<typeof TestABI, 'fnNonContiguousExternals'>
    >[2];
    expect(() => extractEncryptableValues(TestABI, 'fnNonContiguousExternals', badArgs)).toThrow(
      /another parameter sits between two of its encrypted inputs/
    );
  });

  it('rejects an encrypted input with no bytes parameter after it', () => {
    // The pre-transform type is `never` for this layout, so cast to reach the runtime check.
    const badArgs = [1n] as unknown as Parameters<
      typeof extractEncryptableValues<typeof TestABI, 'fnMissingProofSlot'>
    >[2];
    expect(() => extractEncryptableValues(TestABI, 'fnMissingProofSlot', badArgs)).toThrow(
      /no parameter follows its encrypted inputs to take the signature/
    );
  });
});

// Struct-array inputs (`tuple[]` / `tuple[N]`) — e.g. a batch order submission taking
// `Order[]`. The regression: the array itself was walked as one tuple, so the named-component
// lookups found nothing. Extraction handed `undefined` to the encryptable transform instead of
// the real values, and insertion consumed no hashes and collapsed the argument to `{}`.
const structArrayArgs = [
  [
    { value: 1000n, encryptedInput: 300n },
    { value: 2000n, encryptedInput: 400n },
  ],
] as const;

describe('struct arrays', () => {
  it('should extract an encrypted input from every element of a struct array', () => {
    const extracted = extractEncryptableValues(TestABI, 'fnStructArrayContainsEncryptedInput', structArrayArgs);
    expect(extracted).toEqual([Encryptable.uint32(300n), Encryptable.uint32(400n)]);
  });

  it('should extract nothing from an empty struct array', () => {
    const extracted = extractEncryptableValues(TestABI, 'fnStructArrayContainsEncryptedInput', [[]]);
    expect(extracted).toEqual([]);
  });

  it('should extract from a fixed-size struct array', () => {
    const extracted = extractEncryptableValues(TestABI, 'fnStructArrayFixedContainsEncryptedInput', structArrayArgs);
    expect(extracted).toEqual([Encryptable.uint32(300n), Encryptable.uint32(400n)]);
  });

  it('should reject a fixed-size struct array of the wrong length', () => {
    // Cast past the arg type: it now pins `tuple[2]` to exactly two elements, so a short array
    // is a compile error. The runtime guard still has to hold for callers without those types.
    const short = [[{ value: 1000n, encryptedInput: 300n }]] as unknown as Parameters<
      typeof extractEncryptableValues<typeof TestABI, 'fnStructArrayFixedContainsEncryptedInput'>
    >[2];
    expect(() => extractEncryptableValues(TestABI, 'fnStructArrayFixedContainsEncryptedInput', short)).toThrow(
      'Array size mismatch: 2 !== 1'
    );
  });

  it('should insert a hash into every element of a struct array', () => {
    const inserted = insertEncryptedValues(TestABI, 'fnStructArrayContainsEncryptedInput', structArrayArgs, [
      createHash(1n),
      createHash(2n),
      SIGNATURE,
    ]);
    expect(inserted).toEqual([
      [
        { value: 1000n, encryptedInput: createHash(1n) },
        { value: 2000n, encryptedInput: createHash(2n) },
      ],
      SIGNATURE,
    ]);
  });

  it('should insert into a fixed-size struct array', () => {
    const inserted = insertEncryptedValues(TestABI, 'fnStructArrayFixedContainsEncryptedInput', structArrayArgs, [
      createHash(1n),
      createHash(2n),
      SIGNATURE,
    ]);
    expect(inserted).toEqual([
      [
        { value: 1000n, encryptedInput: createHash(1n) },
        { value: 2000n, encryptedInput: createHash(2n) },
      ],
      SIGNATURE,
    ]);
  });

  it('should keep a struct array with no encrypted fields intact', () => {
    const rows = [
      [
        { id: 1n, owner: '0xaaaa000000000000000000000000000000000001' },
        { id: 2n, owner: '0xaaaa000000000000000000000000000000000002' },
      ],
    ] as const;
    expect(extractEncryptableValues(TestABI, 'fnPlainStructArray', rows)).toEqual([]);
    expect(insertEncryptedValues(TestABI, 'fnPlainStructArray', rows, [])).toEqual(rows);
  });

  it('should extract and insert struct-array hashes in the same order', () => {
    const extracted = extractEncryptableValues(TestABI, 'fnStructArrayContainsEncryptedInput', structArrayArgs);
    // The hash at index i must land on the element extraction took its plaintext from.
    const hashes = extracted.map((_item, i) => createHash(BigInt(i + 1)));
    const inserted = insertEncryptedValues(TestABI, 'fnStructArrayContainsEncryptedInput', structArrayArgs, [
      ...hashes,
      SIGNATURE,
    ]);
    const orders = (inserted as readonly unknown[])[0] as readonly { encryptedInput: string }[];
    expect(orders.map((order) => order.encryptedInput)).toEqual(hashes);
  });
});

// Overloaded functions: solc and forge order overloads by selector, so `deposit(uint256)`
// (0xb6b55f25) comes before `deposit(bytes32,bytes)` (0xe29973fc) in the emitted ABI.
const OverloadedDepositABI = [
  {
    type: 'function',
    name: 'deposit',
    inputs: [{ name: 'amount', type: 'uint256', internalType: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'deposit',
    inputs: [
      { name: 'amount', type: 'bytes32', internalType: 'externalEuint32' },
      { name: 'inputProof', type: 'bytes', internalType: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'deposit',
    inputs: [
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
      { name: 'memo', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const;

describe('overloaded functions', () => {
  it('picks the encrypted overload over an earlier plaintext one', () => {
    const args = [42n] as const;
    expect(extractEncryptableValues(OverloadedDepositABI, 'deposit', args)).toEqual([Encryptable.uint32(42n)]);
    expect(insertEncryptedValues(OverloadedDepositABI, 'deposit', args, [createHash(1n), SIGNATURE])).toEqual([
      createHash(1n),
      SIGNATURE,
    ]);
  });

  it('picks the encrypted overload when the plaintext one comes later too', () => {
    // The same three overloads in the opposite order: the choice does not depend on position.
    const reversed: Abi = [...OverloadedDepositABI].reverse();
    expect(extractEncryptableValues<Abi, string>(reversed, 'deposit', [42n])).toEqual([Encryptable.uint32(42n)]);
    expect(insertEncryptedValues<Abi, string>(reversed, 'deposit', [42n], [createHash(1n), SIGNATURE])).toEqual([
      createHash(1n),
      SIGNATURE,
    ]);
  });

  it('picks the overload whose argument count matches', () => {
    const args = [42n, 7n] as const;
    expect(extractEncryptableValues(OverloadedDepositABI, 'deposit', args)).toEqual([]);
    expect(insertEncryptedValues(OverloadedDepositABI, 'deposit', args, [])).toEqual([42n, 7n]);
  });

  it('rejects arguments that match no single overload', () => {
    expect(() => extractEncryptableValues(OverloadedDepositABI, 'deposit', [1n, 2n, 3n] as any)).toThrow(
      /overloaded and 3 argument\(s\) do not select a single overload/
    );
  });
});

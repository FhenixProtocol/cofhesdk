import {
  BrokenLayoutDetectableABI,
  BrokenLayoutUndetectableABI,
  CompiledTestABI,
  ExpectedLayoutABI,
  NoEncryptedInputsABI,
} from './TestABI.generated.js';

/**
 * The input functions of ABITest.sol, one ABI per group. A test that holds for a whole group runs
 * over the group's ABI, so a function added to the contract is tested without further work.
 */
export { BrokenLayoutDetectableABI, BrokenLayoutUndetectableABI, ExpectedLayoutABI, NoEncryptedInputsABI };

/**
 * Entries written by hand, because Solidity cannot produce them: tuples whose components have no
 * name, or only some names. Other compilers and hand-assembled ABIs can.
 */
export const HandWrittenABI = [
  {
    type: 'function',
    name: 'fnUnnamedTupleContainsEncryptedInput',
    inputs: [
      {
        name: 'values',
        type: 'tuple',
        components: [
          { name: '', type: 'uint256', internalType: 'uint256' },
          { name: '', type: 'bytes32', internalType: 'externalEuint32' },
        ],
      },
      { name: 'inputProof', type: 'bytes', internalType: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'fnMixedNameTupleArrayContainsEncryptedInput',
    inputs: [
      {
        name: 'values',
        type: 'tuple[]',
        components: [
          { name: 'value', type: 'uint256', internalType: 'uint256' },
          { name: '', type: 'bytes32', internalType: 'externalEuint32' },
        ],
      },
      { name: 'inputProof', type: 'bytes', internalType: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'fnReturnUnnamedEncryptedTuple',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: '', type: 'uint256', internalType: 'uint256' },
          { name: '', type: 'bytes32', internalType: 'euint32' },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'fnReturnMixedNameEncryptedTupleArray',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'tuple[]',
        components: [
          { name: 'value', type: 'uint256', internalType: 'uint256' },
          { name: '', type: 'bytes32', internalType: 'euint32' },
        ],
      },
    ],
    stateMutability: 'view',
  },
] as const;

/** Every function of ABITest.sol, and the hand-written entries. */
export const TestABI = [...CompiledTestABI, ...HandWrittenABI] as const;

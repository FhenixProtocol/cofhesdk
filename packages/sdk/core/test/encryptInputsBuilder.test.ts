import { describe, it, expect, expectTypeOf, vi, beforeEach } from 'vitest';
import { EncryptInputsBuilder } from '../encrypt/encryptInputsBuilder.js';
import {
  type EncryptableItem,
  FheTypes,
  Encryptable,
  type EncryptableUint128,
  type ExternalUint32Hash,
  EncryptStep,
  type EncryptStepCallbackContext,
  type TfheInitializer,
} from '../types.js';
import { CofheError, CofheErrorCode } from '../error.js';
import { fromHexString, toHexString } from '../utils.js';
import { isAddress } from 'viem';
import { type CofheConfig, createCofheConfigBase } from '../config.js';
import { type ProvingWorker, type ZkBuilderAndCrsGenerator } from '../encrypt/zkPackProveVerify.js';
import { type KeysStorage, createKeysStore } from '../keyStore.js';
import { type FheKeyDeserializer } from '../fetchKeys.js';
import { TestABI } from '../../abi/test/TestABI.js';

const MockZkVerifierUrl = 'http://localhost:3001';

const stringifyWithBigInt = (obj: any): string => JSON.stringify(obj, (_, v) => (typeof v === 'bigint' ? `${v}n` : v));

const parseWithBigInt = (str: string): any =>
  JSON.parse(str, (_, v) => {
    if (typeof v === 'string' && /^\d+n$/.test(v)) {
      return BigInt(v.slice(0, -1));
    }
    return v;
  });

// packMetadata function removed as it's no longer needed
const unpackMetadata = (metadata: string) => {
  const [signer, securityZone, chainId, contractAddr] = metadata.split('-');
  return { signer, securityZone: parseInt(securityZone), chainId: parseInt(chainId), contractAddr };
};

export const deconstructZkPoKMetadata = (
  metadata: Uint8Array
): { accountAddr: string; securityZone: number; chainId: number; contractAddr: string } => {
  if (metadata.length < 73) {
    // 1 + 20 + 32 + 20 = 73 bytes minimum
    throw new CofheError({
      code: CofheErrorCode.InternalError,
      message: 'Invalid metadata: insufficient length',
    });
  }

  // Extract security zone (first byte)
  const securityZone = metadata[0];

  // Extract account address (next 20 bytes)
  const accountBytes = metadata.slice(1, 21);
  const accountAddr = '0x' + toHexString(accountBytes);

  // Extract chain ID (next 32 bytes, big-endian u256)
  const chainIdBytes = metadata.slice(21, 53);

  // Convert from big-endian u256 to number
  let chainId = 0;
  for (let i = 0; i < 32; i++) {
    chainId = (chainId << 8) | chainIdBytes[i];
  }

  // Extract the consuming contract (last 20 bytes)
  const contractAddr = '0x' + toHexString(metadata.slice(53, 73));

  return {
    accountAddr,
    securityZone,
    chainId,
    contractAddr,
  };
};

class MockZkListBuilder {
  private items: EncryptableItem[];
  constructor(items: EncryptableItem[] = []) {
    this.items = items;
  }
  push_boolean(data: boolean): void {
    this.items.push({ utype: FheTypes.Bool, data, securityZone: 0 });
  }
  push_u8(data: number): void {
    this.items.push({ utype: FheTypes.Uint8, data: BigInt(data), securityZone: 0 });
  }
  push_u16(data: number): void {
    this.items.push({ utype: FheTypes.Uint16, data: BigInt(data), securityZone: 0 });
  }
  push_u32(data: number): void {
    this.items.push({ utype: FheTypes.Uint32, data: BigInt(data), securityZone: 0 });
  }
  push_u64(data: bigint): void {
    this.items.push({ utype: FheTypes.Uint64, data, securityZone: 0 });
  }
  push_u128(data: bigint): void {
    this.items.push({ utype: FheTypes.Uint128, data, securityZone: 0 });
  }
  push_u160(data: bigint): void {
    this.items.push({ utype: FheTypes.Uint160, data, securityZone: 0 });
  }
  build_with_proof_packed(_crs: any, metadata: Uint8Array, _computeLoad: 1): MockZkProvenList {
    // Clear items to prevent persisting items between tests
    const returnItems = this.items;
    this.items = [];

    return new MockZkProvenList(returnItems, metadata);
  }
}

const MockCrs = {
  free: () => {},
  safe_serialize: (_serializedSizeLimit: bigint) => new Uint8Array(),
};

// Setup fetch mock for http://localhost:3001/verifyBatch
// Simulates batch verification of a zk proof: one signature covering the whole batch.
// The signature is `${account_addr}-${security_zone}-${chain_id}-${contract_address}-` (a debug
// string, not a real signature) so tests can recover the request payload that was sent for a
// given result. Expects the proof to be created by the MockZkListBuilder `build_with_proof_packed`
// above
const mockFetch = vi.fn();
global.fetch = mockFetch;
const setupZkVerifyMock = () => {
  mockFetch.mockImplementation((url: string, options: any) => {
    if (url === `${MockZkVerifierUrl}/verifyBatch`) {
      const body = JSON.parse(options.body as string);
      const { packed_list, account_addr, security_zone, chain_id, contract_address } = body;

      // Decode the proof data
      const arr = fromHexString(packed_list);
      const decoded = new TextDecoder().decode(arr);
      const decodedData = parseWithBigInt(decoded);
      const { items } = decodedData;

      // Create a mock batch verify result: per-item ct_hash/ct_type, and one shared signature
      const ciphertexts = items.map((item: EncryptableItem) => ({
        ct_hash: BigInt(item.data).toString(),
        ct_type: item.utype,
      }));

      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            status: 'success',
            data: {
              ciphertexts,
              signature: `${account_addr}-${security_zone}-${chain_id}-${contract_address}-`,
              recid: 0,
            },
            error: null,
          }),
      });
    }

    // For other URLs, return a 404
    return Promise.resolve({
      ok: false,
      status: 404,
      text: () => Promise.resolve('Not Found'),
    });
  });
};

// Create a test keysStorage instance (non-persisted for tests)
let keysStorage: KeysStorage;

const insertMockKeys = (chainId: number, securityZone: number) => {
  keysStorage.setFheKey(chainId, securityZone, '0x1234567890');
  keysStorage.setCrs(chainId, securityZone, '0x1234567890');
};

const mockTfhePublicKeyDeserializer: FheKeyDeserializer = (buff: string) => {
  return buff;
};

const mockCompactPkeCrsDeserializer: FheKeyDeserializer = (buff: string) => {
  return buff;
};

const mockInitTfhe: TfheInitializer = () => {
  return Promise.resolve(true);
};

const mockZkBuilderAndCrsGenerator: ZkBuilderAndCrsGenerator = (fhe: string, crs: string) => {
  return {
    zkBuilder: new MockZkListBuilder(),
    zkCrs: MockCrs,
  };
};

const createMockCofheConfig = (chainId: number, zkVerifierUrl: string) => {
  return createCofheConfigBase({
    supportedChains: [
      {
        id: chainId,
        name: 'Mock Chain',
        network: 'Mock Network',
        coFheUrl: MockZkVerifierUrl,
        thresholdNetworkUrl: MockZkVerifierUrl,
        environment: 'TESTNET',
        verifierUrl: zkVerifierUrl,
      },
    ],
  });
};

class MockZkProvenList {
  private items: EncryptableItem[];
  private metadata: Uint8Array;

  constructor(items: EncryptableItem[], metadata: Uint8Array) {
    this.items = items;
    this.metadata = metadata;
  }

  safe_serialize(_serializedSizeLimit: bigint): Uint8Array {
    // Serialize this.items into JSON, then encode as Uint8Array (utf-8)
    const json = stringifyWithBigInt({ items: this.items, metadata: this.metadata });
    return new TextEncoder().encode(json);
  }
}

describe('EncryptInputsBuilder', () => {
  const defaultSender = '0x1234567890123456789012345678901234567890';
  const defaultChainId = 1;
  const defaultConsumingContract = '0xbeefbeefbeefbeefbeefbeefbeefbeefbeefbeef';
  /** The main-thread path's parts, as plain mocks. */
  const defaultMainThread = () => ({
    tfhePublicKeyDeserializer: mockTfhePublicKeyDeserializer,
    compactPkeCrsDeserializer: mockCompactPkeCrsDeserializer,
    zkBuilderAndCrsGenerator: mockZkBuilderAndCrsGenerator,
    initTfhe: mockInitTfhe,
  });
  const createDefaultParams = () => {
    return {
      inputs: [Encryptable.uint128(100n)] as [EncryptableUint128],
      account: defaultSender,
      chainId: defaultChainId,

      config: createMockCofheConfig(defaultChainId, MockZkVerifierUrl),

      proving: { mainThread: defaultMainThread() },
      keysStorage: keysStorage,
      _mocksRequestFn: undefined,
    };
  };

  let builder: EncryptInputsBuilder<[EncryptableUint128]>;

  beforeEach(() => {
    // Create a fresh keysStorage instance for each test (non-persisted)
    keysStorage = createKeysStore(null);
    setupZkVerifyMock();
    insertMockKeys(defaultChainId, 0);
    builder = new EncryptInputsBuilder(createDefaultParams());
    builder.setConsumingContract(defaultConsumingContract);
  });

  describe('constructor and initialization', () => {
    it('should initialize with default values', () => {
      expect(builder).toBeInstanceOf(EncryptInputsBuilder);
    });

    it('should set default security zone to 0', () => {
      const builderWithDefaultZone = new EncryptInputsBuilder({
        ...createDefaultParams(),
        securityZone: undefined,
      });
      // We can't directly test private properties, but we can test behavior
      expect(builderWithDefaultZone).toBeInstanceOf(EncryptInputsBuilder);
    });

    it('should throw an error if config is not set', async () => {
      // Should throw before .execute() is called
      try {
        new EncryptInputsBuilder({
          ...createDefaultParams(),
          config: undefined as unknown as CofheConfig,
        });
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.MissingConfig);
      }
    });

    it('should throw an error if tfhePublicKeyDeserializer is not set', async () => {
      // Should throw before .execute() is called
      try {
        new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: {
            mainThread: {
              ...defaultMainThread(),
              tfhePublicKeyDeserializer: undefined as unknown as FheKeyDeserializer,
            },
          },
        });
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.MissingTfhePublicKeyDeserializer);
      }
    });

    it('should throw an error if compactPkeCrsDeserializer is not set', async () => {
      // Should throw before .execute() is called
      try {
        new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: {
            mainThread: {
              ...defaultMainThread(),
              compactPkeCrsDeserializer: undefined as unknown as FheKeyDeserializer,
            },
          },
        });
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.MissingCompactPkeCrsDeserializer);
      }
    });

    it('should throw an error if initTfhe throws an error', async () => {
      try {
        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: {
            mainThread: {
              ...defaultMainThread(),
              initTfhe: vi.fn().mockRejectedValue(new Error('Failed to initialize TFHE')),
            },
          },
        })
          .setConsumingContract(defaultConsumingContract)
          .execute();
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.InitTfheFailed);
      }
    });

    it('should not throw an error if initTfhe is set', async () => {
      const result = await new EncryptInputsBuilder({
        ...createDefaultParams(),
      })
        .setConsumingContract(defaultConsumingContract)
        .execute();
      expect(result).toBeDefined();
    });
  });

  describe('sender', () => {
    it('should set sender and return builder for chaining', () => {
      const sender = '0x9876543210987654321098765432109876543210';

      const result = builder.setAccount(sender);

      expect(result).toBe(builder);
      expect(result.getAccount()).toBe(sender);
    });

    it('should allow chaining with other methods', () => {
      const sender = '0x1111111111111111111111111111111111111111';
      const securityZone = 5;

      const result = builder
        .setAccount(sender)
        .setSecurityZone(securityZone)
        .onStep(() => {});

      expect(result).toBe(builder);
      expect(result.getAccount()).toBe(sender);
      expect(result.getSecurityZone()).toBe(securityZone);
    });

    it('should throw an error if account is not set', async () => {
      try {
        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          account: undefined,
        }).execute();
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.AccountUninitialized);
      }
    });
  });

  describe('setSecurityZone', () => {
    it('should set security zone and return builder for chaining', () => {
      const securityZone = 42;
      const result = builder.setSecurityZone(securityZone);
      expect(result).toBe(builder);
      expect(result.getSecurityZone()).toBe(securityZone);
    });

    it('should allow chaining with other methods', () => {
      const sender = '0x2222222222222222222222222222222222222222';
      const securityZone = 10;

      const result = builder
        .setSecurityZone(securityZone)
        .setAccount(sender)
        .onStep(() => {});

      expect(result).toBe(builder);
      expect(result.getAccount()).toBe(sender);
      expect(result.getSecurityZone()).toBe(securityZone);
    });

    it("encrypts in the items' security zone when setSecurityZone is not called", async () => {
      insertMockKeys(defaultChainId, 1);
      mockFetch.mockClear();

      const result = await new EncryptInputsBuilder({
        ...createDefaultParams(),
        inputs: [Encryptable.uint128(100n, 1)] as [EncryptableUint128],
      })
        .setConsumingContract(defaultConsumingContract)
        .execute();

      const verifyCall = mockFetch.mock.calls.find(([url]) => url === `${MockZkVerifierUrl}/verifyBatch`);
      const body = JSON.parse(verifyCall![1].body as string);
      const { metadata } = parseWithBigInt(new TextDecoder().decode(fromHexString(body.packed_list)));
      expect(body.security_zone).toBe(1);
      expect(deconstructZkPoKMetadata(Uint8Array.from(Object.values(metadata) as number[])).securityZone).toBe(1);
      expect(unpackMetadata(result[result.length - 1] as string).securityZone).toBe(1);
    });

    it('rejects items from different security zones before fetching keys', async () => {
      const mixed = new EncryptInputsBuilder({
        ...createDefaultParams(),
        inputs: [Encryptable.uint8(1n, 0), Encryptable.uint8(2n, 1)],
      }).setConsumingContract(defaultConsumingContract);
      mockFetch.mockClear();

      await expect(mixed.execute()).rejects.toMatchObject({ code: CofheErrorCode.ZkPackFailed });
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('rejects an item whose security zone differs from setSecurityZone', async () => {
      const conflicting = new EncryptInputsBuilder({
        ...createDefaultParams(),
        inputs: [Encryptable.uint128(100n, 1)] as [EncryptableUint128],
      })
        .setConsumingContract(defaultConsumingContract)
        .setSecurityZone(2);

      await expect(conflicting.execute()).rejects.toMatchObject({ code: CofheErrorCode.ZkPackFailed });
    });
  });

  describe('chainId', () => {
    it('should set chain id and return builder for chaining', () => {
      const chainId = 2;
      const result = builder.setChainId(chainId);
      expect(result).toBe(builder);
      expect(result.getChainId()).toBe(chainId);
    });

    it('should throw an error if chainId is not set', async () => {
      try {
        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          chainId: undefined,
        }).execute();
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.ChainIdUninitialized);
      }
    });
  });

  describe('setConsumingContract', () => {
    it('should set consuming contract and return builder for chaining', () => {
      const contract = '0xdeaddeaddeaddeaddeaddeaddeaddeaddeaddead';
      const result = builder.setConsumingContract(contract);
      expect(result).toBe(builder);
      expect(result.getConsumingContract()).toBe(contract);
    });

    it('should throw an error if consumingContract is not set', async () => {
      try {
        await new EncryptInputsBuilder(createDefaultParams()).execute();
        expect.unreachable('execute() should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.ConsumingContractUninitialized);
      }
    });

    it('accepts a mixed-case consuming contract whose checksum is wrong', async () => {
      // The verifier decodes the address case-insensitively and the chain compares
      // 20 bytes, so a 1.0.0 dApp with such an address must keep working.
      const wrongChecksum = '0xBEEFbeefBEEFbeefBEEFbeefBEEFbeefBEEFbeef';
      expect(isAddress(wrongChecksum)).toBe(false);
      expect(isAddress(wrongChecksum, { strict: false })).toBe(true);

      const result = await new EncryptInputsBuilder(createDefaultParams())
        .setConsumingContract(wrongChecksum)
        .execute();

      expect(Array.isArray(result)).toBe(true);
    });

    it('rejects a consuming contract that is not an address before any encrypt step runs', async () => {
      for (const notAnAddress of ['0x0', 'not-an-address', '0xbeefbeefbeefbeefbeefbeefbeefbeefbeefbee']) {
        const steps = vi.fn();
        const invalid = new EncryptInputsBuilder(createDefaultParams())
          .setConsumingContract(notAnAddress)
          .onStep(steps);
        try {
          await invalid.execute();
          expect.unreachable(`execute() should have thrown for ${notAnAddress}`);
        } catch (error) {
          expect(error, notAnAddress).toBeInstanceOf(CofheError);
          expect((error as CofheError).code, notAnAddress).toBe(CofheErrorCode.ConsumingContractInvalid);
        }
        // Rejected before initTfhe, so no step (and no proving) ever started.
        expect(steps, notAnAddress).not.toHaveBeenCalled();
      }
    });
  });

  describe('for a contract call', () => {
    const tokenAddress = '0xbeefbeefbeefbeefbeefbeefbeefbeefbeefbeef';

    // function fnBlendedInputsIncludingEncryptedInput(uint256 value, externalEuint32 inNumber, bytes inputProof)
    it('returns the arguments, with the hash and the signature in place', async () => {
      const { inputs: _inputs, ...params } = createDefaultParams();

      // What the plain form returns for the same value: the hash and the signature.
      const [hash, signature] = await new EncryptInputsBuilder({ ...params, inputs: [Encryptable.uint32(200n)] })
        .setConsumingContract(tokenAddress)
        .execute();

      // The caller passes the plain values, `value` and `inNumber`, and puts the proof where the
      // function takes it. No setConsumingContract: the called contract is the consuming contract.
      const args = await EncryptInputsBuilder.forCall(params, {
        address: tokenAddress,
        abi: TestABI,
        functionName: 'fnBlendedInputsIncludingEncryptedInput',
        args: (proof) => [500n, 200n, proof],
      }).execute();

      // The arguments are typed from the ABI: uint256, externalEuint32, bytes.
      expectTypeOf(args).toEqualTypeOf<readonly [bigint, ExternalUint32Hash, `0x${string}`]>();
      // `value` is untouched; `inNumber` became its hash; the signature fills `inputProof`.
      expect(args).toEqual([500n, hash, signature]);
    });

    it('signs for another consuming contract when one is set', async () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      const otherContract = '0x00000000000000000000000000000000000000aa';
      const call = () =>
        EncryptInputsBuilder.forCall(params, {
          address: tokenAddress,
          abi: TestABI,
          functionName: 'fnEncryptedInput',
          args: (proof) => [5n, proof],
        });

      // The signature is bound to the consuming contract, so the plain form shows what to expect.
      const signatureFor = async (consumingContract: string) =>
        (
          await new EncryptInputsBuilder({ ...params, inputs: [Encryptable.uint32(5n)] })
            .setConsumingContract(consumingContract)
            .execute()
        )[1];

      const byDefault = await call().execute();
      const overridden = await call().setConsumingContract(otherContract).execute();

      expect(byDefault[1]).toEqual(await signatureFor(tokenAddress));
      expect(overridden[1]).toEqual(await signatureFor(otherContract));
      expect(overridden[1]).not.toEqual(byDefault[1]);
    });

    it('refuses a function that has no encrypted parameters in the ABI', () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      // What a hand-written ABI looks like to the SDK: no `externalEuint32` to find.
      expect(() =>
        EncryptInputsBuilder.forCall(params, {
          address: tokenAddress,
          abi: TestABI,
          // @ts-expect-error the compiler refuses this function too: it has no encrypted inputs
          functionName: 'fnNoEncryptedInputs',
          args: () => [5],
        })
      ).toThrow(expect.objectContaining({ code: CofheErrorCode.InvalidArgument }));
    });

    it('refuses a call whose encrypted array is empty, and names the array, not the ABI', () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      // function fnArrayContainsEncryptedInput(externalEuint32[] inEuint32Array, bytes inputProof)
      const call = () =>
        EncryptInputsBuilder.forCall(params, {
          address: tokenAddress,
          abi: TestABI,
          functionName: 'fnArrayContainsEncryptedInput',
          args: (proof) => [[], proof],
        });
      expect(call).toThrow(
        expect.objectContaining({
          code: CofheErrorCode.InvalidArgument,
          shortMessage:
            'encryptCallArgs: nothing to encrypt for "fnArrayContainsEncryptedInput": `inEuint32Array` is empty',
          context: { functionName: 'fnArrayContainsEncryptedInput', emptyParameters: ['inEuint32Array'] },
        })
      );
      expect(call).not.toThrow(/no encrypted parameters in this ABI/);
    });

    it('refuses a call whose array of structs with encrypted fields is empty', () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      // function fnStructArrayContainsEncryptedInput(ContainsEncryptedInput[] orders, bytes inputProof)
      expect(() =>
        EncryptInputsBuilder.forCall(params, {
          address: tokenAddress,
          abi: TestABI,
          functionName: 'fnStructArrayContainsEncryptedInput',
          args: (proof) => [[], proof],
        })
      ).toThrow(expect.objectContaining({ context: expect.objectContaining({ emptyParameters: ['orders'] }) }));
    });

    it('accepts an empty encrypted array when another encrypted input has a value', () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      // function fnMixedFormsSideBySide(externalEuint32 a, ContainsEncryptedInput s, externalEuint32[] xs, bytes inputProof)
      expect(() =>
        EncryptInputsBuilder.forCall(params, {
          address: tokenAddress,
          abi: TestABI,
          functionName: 'fnMixedFormsSideBySide',
          args: (proof) => [1n, { value: 2n, encryptedInput: 3n }, [], proof],
        })
      ).not.toThrow();
    });

    it('still blames the ABI for a function with no encrypted parameters', () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      expect(() =>
        EncryptInputsBuilder.forCall(params, {
          address: tokenAddress,
          abi: TestABI,
          // @ts-expect-error the compiler refuses this function too: it has no encrypted inputs
          functionName: 'fnNoEncryptedInputs',
          args: () => [5],
        })
      ).toThrow(/has no encrypted parameters in this ABI/);
    });

    it('refuses a function whose proof is not right after its encrypted inputs', () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      // function fnNonContiguousExternals(externalEuint32 a, address to, externalEuint32 b, bytes signature)
      expect(() =>
        EncryptInputsBuilder.forCall(params, {
          address: tokenAddress,
          abi: TestABI,
          // @ts-expect-error the compiler refuses this function too: `to` sits between its encrypted inputs
          functionName: 'fnNonContiguousExternals',
          args: (proof) => [1n, tokenAddress, 2n, proof],
        })
      ).toThrow(
        expect.objectContaining({
          code: CofheErrorCode.InvalidArgument,
          shortMessage:
            'encryptCallArgs: the function "fnNonContiguousExternals" has another parameter between two of its encrypted inputs',
          hint: 'Use client.encryptInputs and pass the results the way the contract takes them.',
        })
      );
    });

    it('refuses args without the proof, and says where to put it', () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      // function fnProofNotLast(address to, externalEuint64 encryptedAmount, bytes inputProof, bytes data)
      expect(() =>
        EncryptInputsBuilder.forCall(params, {
          address: tokenAddress,
          abi: TestABI,
          functionName: 'fnProofNotLast',
          // @ts-expect-error the proof is not in the args
          args: () => [tokenAddress, 1n, '0x1234', '0x5678'],
        })
      ).toThrow(
        expect.objectContaining({
          code: CofheErrorCode.InvalidArgument,
          shortMessage:
            'encryptCallArgs: the proof is not in "inputProof", the `bytes` parameter right after the encrypted inputs of "fnProofNotLast"',
        })
      );
    });

    it('rejects a plain value of the wrong type at compile time', () => {
      const { inputs: _inputs, ...params } = createDefaultParams();
      EncryptInputsBuilder.forCall(params, {
        address: tokenAddress,
        abi: TestABI,
        functionName: 'fnBlendedInputsIncludingEncryptedInput',
        // @ts-expect-error inNumber is a uint32: a bigint or a string, not a boolean
        args: (proof) => [500n, true, proof],
      });
    });
  });

  describe('zkVerifierUrl', () => {
    it('should throw if zkVerifierUrl is not set', async () => {
      try {
        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          inputs: [Encryptable.uint128(100n)] as [EncryptableUint128],
          account: '0x1234567890123456789012345678901234567890',
          chainId: 1,
          config: createMockCofheConfig(defaultChainId, undefined as unknown as string),
        })
          .setConsumingContract(defaultConsumingContract)
          .execute();
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.ZkVerifierUrlUninitialized);
      }
    });
  });

  describe('onStep', () => {
    it('should set step callback and return builder for chaining', () => {
      const callback = vi.fn();
      const result = builder.onStep(callback);
      expect(result).toBe(builder);
    });

    it('should allow chaining with other methods', () => {
      const callback = vi.fn();
      const result = builder.onStep(callback).setSecurityZone(15);

      expect(result).toBe(builder);
    });
  });

  describe('encrypt', () => {
    it('should execute the full encryption flow with step callbacks', async () => {
      const stepCallback = vi.fn();
      builder.onStep(stepCallback);

      const result = await builder.execute();

      // Verify step callbacks were called in order
      expect(stepCallback).toHaveBeenCalledTimes(10);

      expect(stepCallback).toHaveBeenNthCalledWith(
        1,
        EncryptStep.InitTfhe,
        expect.objectContaining({
          isStart: true,
          isEnd: false,
          duration: 0,
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        2,
        EncryptStep.InitTfhe,
        expect.objectContaining({
          isStart: false,
          isEnd: true,
          duration: expect.any(Number),
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        3,
        EncryptStep.FetchKeys,
        expect.objectContaining({
          isStart: true,
          isEnd: false,
          duration: 0,
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        4,
        EncryptStep.FetchKeys,
        expect.objectContaining({
          isStart: false,
          isEnd: true,
          duration: expect.any(Number),
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        5,
        EncryptStep.Pack,
        expect.objectContaining({
          isStart: true,
          isEnd: false,
          duration: 0,
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        6,
        EncryptStep.Pack,
        expect.objectContaining({
          isStart: false,
          isEnd: true,
          duration: expect.any(Number),
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        7,
        EncryptStep.Prove,
        expect.objectContaining({
          isStart: true,
          isEnd: false,
          duration: 0,
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        8,
        EncryptStep.Prove,
        expect.objectContaining({
          isStart: false,
          isEnd: true,
          duration: expect.any(Number),
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        9,
        EncryptStep.Verify,
        expect.objectContaining({
          isStart: true,
          isEnd: false,
          duration: 0,
        })
      );
      expect(stepCallback).toHaveBeenNthCalledWith(
        10,
        EncryptStep.Verify,
        expect.objectContaining({
          isStart: false,
          isEnd: true,
          duration: expect.any(Number),
        })
      );

      // Verify result structure
      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);

      // Verify result embedded metadata
      const signature = result[result.length - 1] as string;
      const encryptedMetadata = unpackMetadata(signature);
      expect(encryptedMetadata).toBeDefined();
      expect(encryptedMetadata.signer).toBe(defaultSender);
      expect(encryptedMetadata.securityZone).toBe(0);
      expect(encryptedMetadata.chainId).toBe(defaultChainId);
    });

    it('binds the consuming contract into the proof metadata', async () => {
      mockFetch.mockClear();

      await builder.execute();

      const verifyCall = mockFetch.mock.calls.find(([url]) => url === `${MockZkVerifierUrl}/verifyBatch`);
      expect(verifyCall).toBeDefined();
      const body = JSON.parse(verifyCall![1].body as string);
      const { metadata } = parseWithBigInt(new TextDecoder().decode(fromHexString(body.packed_list)));
      const embedded = deconstructZkPoKMetadata(Uint8Array.from(Object.values(metadata) as number[]));
      expect(embedded.accountAddr).toBe(defaultSender);
      expect(embedded.securityZone).toBe(0);
      expect(embedded.chainId).toBe(defaultChainId);
      expect(embedded.contractAddr).toBe(defaultConsumingContract);
    });

    it('should use overridden account when set', async () => {
      const overriddenSender = '0x5555555555555555555555555555555555555555';
      builder.setAccount(overriddenSender);

      const result = await builder.execute();

      // Verify result embedded metadata
      const signature = result[result.length - 1] as string;
      const encryptedMetadata = unpackMetadata(signature);
      expect(encryptedMetadata).toBeDefined();
      expect(encryptedMetadata.signer).toBe(overriddenSender);
      expect(encryptedMetadata.securityZone).toBe(0);
      expect(encryptedMetadata.chainId).toBe(defaultChainId);
    });

    it('should use overridden security zone when set', async () => {
      const overriddenZone = 7;
      builder.setSecurityZone(overriddenZone);

      insertMockKeys(defaultChainId, overriddenZone);

      const result = await builder.execute();

      // Verify result embedded metadata
      const signature = result[result.length - 1] as string;
      const encryptedMetadata = unpackMetadata(signature);
      expect(encryptedMetadata).toBeDefined();
      expect(encryptedMetadata.signer).toBe(defaultSender);
      expect(encryptedMetadata.securityZone).toBe(overriddenZone);
      expect(encryptedMetadata.chainId).toBe(defaultChainId);
    });

    it('should work without step callback', async () => {
      // No step callback set
      const result = await builder.execute();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      // Should not throw when no callback is set
    });

    it('should handle multiple input types', async () => {
      const multiInputBuilder = new EncryptInputsBuilder({
        ...createDefaultParams(),
        inputs: [Encryptable.uint128(100n), Encryptable.bool(true)] as [
          ReturnType<typeof Encryptable.uint128>,
          ReturnType<typeof Encryptable.bool>,
        ],
      });
      multiInputBuilder.setConsumingContract(defaultConsumingContract);

      const result = await multiInputBuilder.execute();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });

    it('should throw an error if total bits exceeds 2048', async () => {
      try {
        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          inputs: [
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
            Encryptable.uint128(100n),
          ],
        })
          .setConsumingContract(defaultConsumingContract)
          .execute();
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.ZkPackFailed);
      }
    });

    it('should throw an error if utype is invalid', async () => {
      try {
        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          inputs: [
            {
              data: 10n,
              utype: FheTypes.Uint10, // Invalid utype
            },
          ] as unknown as [EncryptableItem],
        });
      } catch (error) {
        expect(error).toBeInstanceOf(CofheError);
        expect((error as CofheError).code).toBe(CofheErrorCode.ZkPackFailed);
      }
    });
  });

  // TODO: Implement error handling tests
  // describe('error handling', () => {
  //   it('should handle ZK pack errors gracefully', async () => {
  //     const result = await builder.execute();
  //     expectResultError(result, CofheErrorCode.InternalError, 'ZK pack failed');
  //   });

  //   it('should handle ZK prove errors gracefully', async () => {
  //     const result = await builder.execute();
  //     expectResultError(result, CofheErrorCode.InternalError, 'ZK prove failed');
  //   });

  //   it('should handle ZK verify errors gracefully', async () => {
  //     const result = await builder.execute();
  //     expectResultError(result, CofheErrorCode.InternalError, 'ZK verify failed');
  //   });
  // });

  describe('integration scenarios', () => {
    it('should work with the complete builder chain', async () => {
      const sender = '0x9999999999999999999999999999999999999999';
      const securityZone = 3;

      insertMockKeys(defaultChainId, securityZone);

      const stepCallback = vi.fn();
      const result = await builder.setAccount(sender).setSecurityZone(securityZone).onStep(stepCallback).execute();

      expect(result).toBeDefined();
      expect(stepCallback).toHaveBeenCalledTimes(10);

      // Verify result embedded metadata
      const signature = result[result.length - 1] as string;
      const encryptedMetadata = unpackMetadata(signature);
      expect(encryptedMetadata).toBeDefined();
      expect(encryptedMetadata.signer).toBe(sender);
      expect(encryptedMetadata.securityZone).toBe(securityZone);
      expect(encryptedMetadata.chainId).toBe(defaultChainId);
    });

    it('should maintain state across method calls', async () => {
      const sender = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      const securityZone = 99;

      insertMockKeys(defaultChainId, securityZone);

      builder.setAccount(sender);
      builder.setSecurityZone(securityZone);

      // Call encrypt multiple times to ensure state is maintained
      const result1 = await builder.execute();
      const result2 = await builder.execute();

      expect(result1).toBeDefined();
      expect(result2).toBeDefined();

      // Verify result embedded metadata
      const signature1 = result1[result1.length - 1] as string;
      const encryptedMetadata1 = unpackMetadata(signature1);
      expect(encryptedMetadata1).toBeDefined();
      expect(encryptedMetadata1.signer).toBe(sender);
      expect(encryptedMetadata1.securityZone).toBe(securityZone);
      expect(encryptedMetadata1.chainId).toBe(defaultChainId);

      // Verify result embedded metadata
      const signature2 = result2[result2.length - 1] as string;
      const encryptedMetadata2 = unpackMetadata(signature2);
      expect(encryptedMetadata2).toBeDefined();
      expect(encryptedMetadata2.signer).toBe(sender);
      expect(encryptedMetadata2.securityZone).toBe(securityZone);
      expect(encryptedMetadata2.chainId).toBe(defaultChainId);
    });
  });

  describe('execute() batch result shape', () => {
    it('execute() returns [hash, signature] for a single input', async () => {
      const result = await builder.execute();
      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(2); // 1 hash + 1 signature
    });

    it('execute() returns [hash1, hash2, signature] for two inputs', async () => {
      const result = await new EncryptInputsBuilder({
        ...createDefaultParams(),
        inputs: [Encryptable.uint128(100n), Encryptable.bool(true)] as [
          ReturnType<typeof Encryptable.uint128>,
          ReturnType<typeof Encryptable.bool>,
        ],
      })
        .setConsumingContract(defaultConsumingContract)
        .execute();

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(3); // 2 hashes + 1 signature
    });

    it('should be composable with other builder methods', async () => {
      const overriddenSender = '0x5555555555555555555555555555555555555555';
      const result = await builder.setAccount(overriddenSender).execute();

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(2);
    });
  });

  describe('the two proving paths', () => {
    const workerProof = new TextEncoder().encode('{"items":[],"metadata":[]}');
    type StepCallback = (step: EncryptStep, context?: EncryptStepCallbackContext) => void;
    const endOf = (calls: Array<Parameters<StepCallback>>, wanted: EncryptStep) =>
      calls.filter(([step, context]) => step === wanted && context?.isEnd).map(([, context]) => context);

    /** A proving worker in which every step succeeds, unless a step is replaced. */
    const mockProvingWorker = (replace: Partial<ProvingWorker> = {}) => ({
      initTfhe: vi.fn(replace.initTfhe ?? (async () => ({ tfheInitializationExecuted: true }))),
      fetchKeys: vi.fn(
        replace.fetchKeys ?? (async () => ({ fheKeyFetchedFromCoFHE: false, crsFetchedFromCoFHE: false }))
      ),
      prove: vi.fn(replace.prove ?? (async () => workerProof)),
    });

    /** The parts only the main-thread path uses, as spies. */
    const mainThreadParts = () => ({
      initTfhe: vi.fn(mockInitTfhe),
      tfhePublicKeyDeserializer: vi.fn(mockTfhePublicKeyDeserializer),
      compactPkeCrsDeserializer: vi.fn(mockCompactPkeCrsDeserializer),
      zkBuilderAndCrsGenerator: vi.fn(mockZkBuilderAndCrsGenerator),
    });

    describe('worker path', () => {
      it('does nothing heavy on this thread: no TFHE, no keys, no packing', async () => {
        const provingWorker = mockProvingWorker();
        const mainThread = mainThreadParts();
        const onStep = vi.fn<StepCallback>();

        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: { mainThread, worker: { instance: provingWorker } },
        })
          .setConsumingContract(defaultConsumingContract)
          .onStep(onStep)
          .execute();

        expect(mainThread.initTfhe).not.toHaveBeenCalled();
        expect(mainThread.tfhePublicKeyDeserializer).not.toHaveBeenCalled();
        expect(mainThread.compactPkeCrsDeserializer).not.toHaveBeenCalled();
        expect(mainThread.zkBuilderAndCrsGenerator).not.toHaveBeenCalled();

        const proveEnds = endOf(onStep.mock.calls, EncryptStep.Prove);
        expect(proveEnds).toEqual([expect.objectContaining({ usedWorker: true })]);
        expect(proveEnds[0]?.workerFailedError).toBeUndefined();
      });

      it('has the worker do each step, telling it which keys to use', async () => {
        const provingWorker = mockProvingWorker();
        const target = { coFheUrl: MockZkVerifierUrl, chainId: defaultChainId, securityZone: 0 };

        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: { mainThread: defaultMainThread(), worker: { instance: provingWorker } },
        })
          .setConsumingContract(defaultConsumingContract)
          .execute();

        expect(provingWorker.initTfhe).toHaveBeenCalledTimes(1);
        expect(provingWorker.fetchKeys).toHaveBeenCalledExactlyOnceWith(target);
        expect(provingWorker.prove).toHaveBeenCalledExactlyOnceWith(target, expect.any(Array), expect.any(Uint8Array));
      });

      it('reports every step, with what the worker said about it', async () => {
        const provingWorker = mockProvingWorker({
          fetchKeys: async () => ({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true }),
        });
        const onStep = vi.fn<StepCallback>();

        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: { mainThread: defaultMainThread(), worker: { instance: provingWorker } },
        })
          .setConsumingContract(defaultConsumingContract)
          .onStep(onStep)
          .execute();

        expect(endOf(onStep.mock.calls, EncryptStep.InitTfhe)).toEqual([
          expect.objectContaining({ tfheInitializationExecuted: true }),
        ]);
        expect(endOf(onStep.mock.calls, EncryptStep.FetchKeys)).toEqual([
          expect.objectContaining({ fheKeyFetchedFromCoFHE: true, crsFetchedFromCoFHE: true }),
        ]);
        // The Pack step is still reported, so a progress display keeps its five steps.
        expect(endOf(onStep.mock.calls, EncryptStep.Pack)).toEqual([expect.objectContaining({ packedInWorker: true })]);
      });

      it('rejects a value outside its type before the worker is asked to prove', async () => {
        const provingWorker = mockProvingWorker();

        const outOfRange = new EncryptInputsBuilder({
          ...createDefaultParams(),
          inputs: [{ ...Encryptable.uint8(1n), data: 256n }] as unknown as [EncryptableUint128],
          proving: { mainThread: defaultMainThread(), worker: { instance: provingWorker } },
        }).setConsumingContract(defaultConsumingContract);

        await expect(outOfRange.execute()).rejects.toThrow();
        expect(provingWorker.prove).not.toHaveBeenCalled();
      });

      it('enforces the bit limit before the worker is asked to prove', async () => {
        const provingWorker = mockProvingWorker();

        const tooManyBits = new EncryptInputsBuilder({
          ...createDefaultParams(),
          // 17 x 128 bits = 2176 bits, over the 2048-bit limit.
          inputs: Array.from({ length: 17 }, () => Encryptable.uint128(1n)) as unknown as [EncryptableUint128],
          proving: { mainThread: defaultMainThread(), worker: { instance: provingWorker } },
        }).setConsumingContract(defaultConsumingContract);

        await expect(tooManyBits.execute()).rejects.toMatchObject({ code: CofheErrorCode.ZkPackFailed });
        expect(provingWorker.prove).not.toHaveBeenCalled();
      });
    });

    describe('main-thread path', () => {
      it('is used, and the worker left alone, when workers are off', async () => {
        const provingWorker = mockProvingWorker();
        const mainThread = mainThreadParts();
        const onStep = vi.fn<StepCallback>();

        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: { mainThread, worker: { instance: provingWorker } },
        })
          .setConsumingContract(defaultConsumingContract)
          .setUseWorker(false)
          .onStep(onStep)
          .execute();

        expect(provingWorker.initTfhe).not.toHaveBeenCalled();
        expect(provingWorker.fetchKeys).not.toHaveBeenCalled();
        expect(provingWorker.prove).not.toHaveBeenCalled();

        expect(mainThread.initTfhe).toHaveBeenCalledTimes(1);
        expect(mainThread.zkBuilderAndCrsGenerator).toHaveBeenCalledTimes(1);
        expect(endOf(onStep.mock.calls, EncryptStep.Pack)).toEqual([
          expect.objectContaining({ packedInWorker: false }),
        ]);
        expect(endOf(onStep.mock.calls, EncryptStep.Prove)).toEqual([expect.objectContaining({ usedWorker: false })]);
      });
    });

    describe('falling back from the worker', () => {
      const failing = (message: string) => async () => {
        throw new Error(message);
      };

      it.each([
        ['starting TFHE', { initTfhe: failing('worker is gone') }],
        ['fetching the keys', { fetchKeys: failing('worker is gone') }],
        ['proving', { prove: failing('worker is gone') }],
      ] as const)('does the whole encrypt on this thread when the worker fails %s', async (_when, replace) => {
        const provingWorker = mockProvingWorker(replace);
        const mainThread = mainThreadParts();
        const onStep = vi.fn<StepCallback>();

        const result = await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: { mainThread, worker: { instance: provingWorker } },
        })
          .setConsumingContract(defaultConsumingContract)
          .onStep(onStep)
          .execute();

        expect(result).toBeDefined();
        // The main-thread path starts from the beginning, whatever the worker had already done.
        expect(mainThread.initTfhe).toHaveBeenCalledTimes(1);
        expect(mainThread.zkBuilderAndCrsGenerator).toHaveBeenCalledTimes(1);
        expect(endOf(onStep.mock.calls, EncryptStep.Prove)).toEqual([
          expect.objectContaining({ usedWorker: false, workerFailedError: 'worker is gone' }),
        ]);
      });

      it("reports the steps of both runs: the worker's up to the failed one, then the main thread's from the start", async () => {
        const provingWorker = mockProvingWorker({ fetchKeys: failing('worker is gone') });
        const onStep = vi.fn<StepCallback>();

        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: { mainThread: defaultMainThread(), worker: { instance: provingWorker } },
        })
          .setConsumingContract(defaultConsumingContract)
          .onStep(onStep)
          .execute();

        const events = onStep.mock.calls
          .filter(([step]) => step !== EncryptStep.Verify)
          .map(([step, context]) => [
            step,
            context?.isStart ? 'start' : 'end',
            context?.inWorker ? 'worker' : context?.workerFailedError ? 'fallback' : 'main thread',
          ]);
        expect(events).toEqual([
          [EncryptStep.InitTfhe, 'start', 'worker'],
          [EncryptStep.InitTfhe, 'end', 'worker'],
          // The failed step has a start and no end.
          [EncryptStep.FetchKeys, 'start', 'worker'],
          [EncryptStep.InitTfhe, 'start', 'fallback'],
          [EncryptStep.InitTfhe, 'end', 'fallback'],
          [EncryptStep.FetchKeys, 'start', 'fallback'],
          [EncryptStep.FetchKeys, 'end', 'fallback'],
          [EncryptStep.Pack, 'start', 'fallback'],
          [EncryptStep.Pack, 'end', 'fallback'],
          [EncryptStep.Prove, 'start', 'fallback'],
          [EncryptStep.Prove, 'end', 'fallback'],
        ]);
      });

      it('says on every event of the fallback run why the worker failed', async () => {
        const provingWorker = mockProvingWorker({ prove: failing('worker is gone') });
        const onStep = vi.fn<StepCallback>();

        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: { mainThread: defaultMainThread(), worker: { instance: provingWorker } },
        })
          .setConsumingContract(defaultConsumingContract)
          .onStep(onStep)
          .execute();

        const fallbackContexts = onStep.mock.calls
          .map(([, context]) => context)
          .filter((context) => context?.inWorker === false);
        expect(fallbackContexts).toHaveLength(8);
        for (const context of fallbackContexts) {
          expect(context).toMatchObject({ inWorker: false, workerFailedError: 'worker is gone' });
        }
      });

      it('marks no event as a fallback when the main thread was the first choice', async () => {
        const onStep = vi.fn<StepCallback>();

        await new EncryptInputsBuilder({ ...createDefaultParams(), proving: { mainThread: defaultMainThread() } })
          .setConsumingContract(defaultConsumingContract)
          .onStep(onStep)
          .execute();

        const pathEvents = onStep.mock.calls
          .filter(([step]) => step !== EncryptStep.Verify)
          .map(([, context]) => context);
        expect(pathEvents).toHaveLength(8);
        for (const context of pathEvents) {
          expect(context).toMatchObject({ inWorker: false });
          expect(context?.workerFailedError).toBeUndefined();
        }
      });

      it('does not go back to the worker once it has failed', async () => {
        const provingWorker = mockProvingWorker({ initTfhe: failing('worker is gone') });

        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: { mainThread: defaultMainThread(), worker: { instance: provingWorker } },
        })
          .setConsumingContract(defaultConsumingContract)
          .execute();

        expect(provingWorker.fetchKeys).not.toHaveBeenCalled();
        expect(provingWorker.prove).not.toHaveBeenCalled();
      });

      it('takes the keys the worker stored instead of downloading them again', async () => {
        // This thread holds no keys: only the worker's store has them.
        keysStorage = createKeysStore(null);
        const readWorkerStoredKeys = vi.fn(async () => ({ fheKey: '0x1234567890', crs: '0x1234567890' }));
        const provingWorker = mockProvingWorker({ prove: failing('worker is gone') });
        const fetchSpy = vi.spyOn(globalThis, 'fetch');

        await new EncryptInputsBuilder({
          ...createDefaultParams(),
          proving: {
            mainThread: defaultMainThread(),
            worker: { instance: provingWorker, readStoredKeys: readWorkerStoredKeys },
          },
        })
          .setConsumingContract(defaultConsumingContract)
          .execute();

        expect(readWorkerStoredKeys).toHaveBeenCalledExactlyOnceWith(defaultChainId, 0);
        expect(keysStorage.getFheKey(defaultChainId, 0)).toBe('0x1234567890');
        expect(keysStorage.getCrs(defaultChainId, 0)).toBe('0x1234567890');
        const keyDownloads = fetchSpy.mock.calls.filter(([url]) => /GetNetworkPublicKey|GetCrs/.test(String(url)));
        expect(keyDownloads).toEqual([]);
        fetchSpy.mockRestore();
      });
    });
  });

  describe('setUseWorker and getUseWorker', () => {
    it('should have setUseWorker method', () => {
      expect(builder).toHaveProperty('setUseWorker');
      expect(typeof builder.setUseWorker).toBe('function');
    });

    it('should have getUseWorker method', () => {
      expect(builder).toHaveProperty('getUseWorker');
      expect(typeof builder.getUseWorker).toBe('function');
    });

    it('should return builder for method chaining', () => {
      const returnedBuilder = builder.setUseWorker(false);
      expect(returnedBuilder).toBe(builder);
    });

    it('should allow chaining with other builder methods', () => {
      const chainedBuilder = builder.setUseWorker(false).onStep(() => {});
      expect(chainedBuilder).toBeDefined();
      expect(chainedBuilder).toHaveProperty('execute');
    });

    it('should accept true and false parameters without throwing', () => {
      expect(() => builder.setUseWorker(true)).not.toThrow();
      expect(() => builder.setUseWorker(false)).not.toThrow();
    });

    it('should return current useWorker value via getUseWorker', () => {
      builder.setUseWorker(true);
      expect(builder.getUseWorker()).toBe(true);

      builder.setUseWorker(false);
      expect(builder.getUseWorker()).toBe(false);
    });

    it('should reflect changes across multiple setUseWorker calls', () => {
      builder.setUseWorker(true);
      expect(builder.getUseWorker()).toBe(true);

      builder.setUseWorker(false);
      expect(builder.getUseWorker()).toBe(false);

      builder.setUseWorker(true);
      expect(builder.getUseWorker()).toBe(true);
    });

    it('should default useWorker based on config.useWorkers', () => {
      const configWithWorkers = createMockCofheConfig(defaultChainId, MockZkVerifierUrl);
      const builderWithWorkers = new EncryptInputsBuilder({
        ...createDefaultParams(),
        config: configWithWorkers,
      });
      expect(builderWithWorkers.getUseWorker()).toBe(configWithWorkers.useWorkers);
    });
  });
});

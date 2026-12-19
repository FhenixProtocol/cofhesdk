import { describe, expect, it } from 'vitest';
import { padHex, parseAbi, toFunctionSelector, type Hex } from 'viem';
import { describeShareMetadata } from '../describe';
import { encodeShareMetadata } from '../encode';
import { BALANCE_OF, CONFIDENTIAL_TRANSFER, FUSD, FUSDY, ISSUER, SAMPLE } from './fixtures';

const TOKEN_ABI = parseAbi([
  'function confidentialBalanceOf(address account) view returns (bytes32 balance)',
  'function allowanceAt(address owner, uint256 epoch) view returns (bytes32 previous, bytes32 current)',
  'event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)',
]);

/** A share by the sample issuer carrying that blob. */
const share = (metadata: Hex | undefined, handles: readonly Hex[] = SAMPLE.handles) => ({
  issuer: ISSUER,
  handles,
  metadata,
});

describe('describeShareMetadata', () => {
  it('names the functions and events of the real sample from the ABIs', () => {
    const items = describeShareMetadata(share(SAMPLE.blob), { [FUSD]: TOKEN_ABI, [FUSDY]: TOKEN_ABI })!;
    expect(items).toHaveLength(7);

    const [balance] = items;
    expect(balance).toMatchObject({
      kind: 'stored',
      index: 0,
      handle: SAMPLE.handles[0],
      contract: FUSD,
      block: 314285327n,
      selector: BALANCE_OF,
      function: { name: 'confidentialBalanceOf', signature: 'confidentialBalanceOf(address)' },
      args: [{ name: 'account', type: 'address', isIssuer: true, value: ISSUER, raw: padHex(ISSUER, { size: 32 }) }],
      output: { name: 'balance', type: 'bytes32' },
    });

    const transfer = items[6];
    expect(transfer).toMatchObject({
      kind: 'event',
      index: 6,
      contract: FUSDY,
      block: 314217333n,
      txIndex: 12,
      logIndex: 115,
      selector: CONFIDENTIAL_TRANSFER,
      event: {
        name: 'ConfidentialTransfer',
        signature: 'ConfidentialTransfer(address,address,bytes32)',
        inputs: [
          { name: 'from', type: 'address', indexed: true },
          { name: 'to', type: 'address', indexed: true },
          { name: 'amount', type: 'bytes32', indexed: true },
        ],
      },
    });
  });

  it('matches ABI addresses case-insensitively', () => {
    const [item] = describeShareMetadata(share(SAMPLE.blob), {
      [FUSD.toLowerCase() as `0x${string}`]: TOKEN_ABI,
    })!;
    expect(item.kind === 'stored' && item.function?.name).toBe('confidentialBalanceOf');
  });

  it('decodes literal arguments with their ABI types, and names a later return word', () => {
    const blob = encodeShareMetadata([
      {
        kind: 'stored',
        contract: FUSD,
        selector: toFunctionSelector('allowanceAt(address,uint256)'),
        args: [{ type: 'issuer' }, { type: 'word', value: padHex('0x07', { size: 32 }) }],
        returnWord: 1,
        block: 1n,
      },
    ]);
    const [item] = describeShareMetadata(share(blob, [SAMPLE.handles[0]]), { [FUSD]: TOKEN_ABI })!;
    expect(item).toMatchObject({
      kind: 'stored',
      function: { name: 'allowanceAt' },
      args: [
        { name: 'owner', type: 'address', isIssuer: true, value: ISSUER },
        { name: 'epoch', type: 'uint256', isIssuer: false, value: 7n },
      ],
      output: { name: 'current', type: 'bytes32' },
    });
  });

  it('names the output that holds the return word when an earlier output takes several words', () => {
    // `returnWord` counts 32-byte words of the return data, not outputs: a `uint256[2]` and a
    // static `(uint256,uint256)` tuple each take two words before the ctHash.
    const abi = parseAbi([
      'struct Point { uint256 x; uint256 y; }',
      'function pairThenHandles() view returns (uint256[2] pair, bytes32 first, bytes32 second)',
      'function pointThenHandle() view returns (Point point, bytes32 handle)',
      'function listThenHandle() view returns (uint256[] list, bytes32 handle)',
      'function handles() view returns (bytes32[3] all)',
    ]);
    const labelAt = (signature: string, returnWord: number) => ({
      kind: 'stored' as const,
      contract: FUSD,
      selector: toFunctionSelector(signature),
      args: [],
      returnWord,
      block: 1n,
    });
    const blob = encodeShareMetadata([
      labelAt('pairThenHandles()', 2),
      labelAt('pairThenHandles()', 3),
      labelAt('pointThenHandle()', 2),
      // a dynamic output takes one word (its offset) in the head
      labelAt('listThenHandle()', 1),
      // a word inside a fixed array: the array is the output that holds it
      labelAt('handles()', 1),
    ]);
    const items = describeShareMetadata(share(blob, SAMPLE.handles.slice(0, 5)), { [FUSD]: abi })!;
    const outputs = items.map((item) => (item.kind === 'stored' ? item.output : undefined));
    expect(outputs).toEqual([
      { name: 'first', type: 'bytes32' },
      { name: 'second', type: 'bytes32' },
      { name: 'handle', type: 'bytes32' },
      { name: 'handle', type: 'bytes32' },
      { name: 'all', type: 'bytes32[3]' },
    ]);
  });

  it('leaves the output null when the return word is past the outputs', () => {
    const blob = encodeShareMetadata([
      {
        kind: 'stored',
        contract: FUSD,
        selector: toFunctionSelector('allowanceAt(address,uint256)'),
        args: [{ type: 'issuer' }, { type: 'word', value: padHex('0x07', { size: 32 }) }],
        returnWord: 2,
        block: 1n,
      },
    ]);
    const [item] = describeShareMetadata(share(blob, [SAMPLE.handles[0]]), { [FUSD]: TOKEN_ABI })!;
    expect(item).toMatchObject({ kind: 'stored', function: { name: 'allowanceAt' }, output: null });
  });

  it('leaves an item raw without an ABI, and never throws for it', () => {
    const items = describeShareMetadata(share(SAMPLE.blob))!;
    expect(items[0]).toMatchObject({ kind: 'stored', function: null, output: null, selector: BALANCE_OF });
    // the issuer comes from the share, ABI or not
    expect(items[0].kind === 'stored' && items[0].args[0]).toMatchObject({
      isIssuer: true,
      raw: padHex(ISSUER, { size: 32 }),
      value: ISSUER,
    });
    expect(items[2]).toMatchObject({ kind: 'event', event: null, selector: CONFIDENTIAL_TRANSFER, logIndex: 30 });
  });

  it('marks an unlabelled value', () => {
    const blob = encodeShareMetadata([{ kind: 'unlabelled' }]);
    expect(describeShareMetadata(share(blob, [SAMPLE.handles[0]]))).toEqual([
      { kind: 'unlabelled', index: 0, handle: SAMPLE.handles[0], label: { kind: 'unlabelled' } },
    ]);
  });

  it('is null for a share without labels', () => {
    expect(describeShareMetadata(share('0x'))).toBeNull();
    expect(describeShareMetadata(share(undefined))).toBeNull();
  });
});

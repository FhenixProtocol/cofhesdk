import { MockCoFHEAddressBookArtifact } from './MockCoFHEAddressBook';
import { TaskManagerLibArtifact } from './TaskManagerLib';
import { MockTaskManagerArtifact } from './MockTaskManager';
import { MockACLArtifact } from './MockACL';
import { MockZkVerifierArtifact } from './MockZkVerifier';
import { MockThresholdNetworkArtifact } from './MockThresholdNetwork';

/** Where a compiled contract's bytecode has placeholders for library addresses. */
export type LinkReferences = Record<string, Record<string, { start: number; length: number }[]>>;

/**
 * Fills the library placeholders in a compiled contract's bytecode. MockTaskManager inherits the
 * real TaskManager, which calls the external TaskManagerLib, so its bytecode is not usable until
 * the address of that library is written into it.
 * @param libraries Addresses of the libraries, by library name.
 */
export function linkBytecode(
  bytecode: string,
  linkReferences: LinkReferences | undefined,
  libraries: Record<string, string>
): string {
  let linked = bytecode;
  for (const fileReferences of Object.values(linkReferences ?? {})) {
    for (const [libraryName, references] of Object.entries(fileReferences)) {
      const address = libraries[libraryName];
      if (address == null) throw new Error(`No address given for library ${libraryName}`);
      for (const { start, length } of references) {
        linked =
          linked.slice(0, 2 + start * 2) + address.slice(2).toLowerCase() + linked.slice(2 + (start + length) * 2);
      }
    }
  }
  return linked;
}

/** A contract call, in the shape both ethers and viem can make. */
export type MockContractCall = {
  address: string;
  abi: any;
  functionName: string;
  args: readonly unknown[];
};

/**
 * What `deployMockStack` needs from the chain it deploys to. Each toolchain (Hardhat 2 with
 * ethers, Hardhat 3 with viem, a bare Anvil node) supplies these few operations; the deployment
 * itself is written once.
 */
export type MockDeployHost = {
  /** The account that becomes admin of the mocks. `write` sends from it. */
  admin: string;
  /** The runtime bytecode the toolchain compiled for a contract, with its library placeholders. */
  readArtifact(contractName: string): Promise<{ deployedBytecode: string; deployedLinkReferences?: LinkReferences }>;
  /** Sets the code of an address (`hardhat_setCode`, `anvil_setCode`). */
  setCode(address: string, code: string): Promise<void>;
  /** Sets the balance of an address, in wei. */
  setBalance(address: string, wei: bigint): Promise<void>;
  /** Sends a transaction from `admin` and waits for it to be mined. */
  write(call: MockContractCall): Promise<void>;
  /** Makes a read-only call. */
  read(call: MockContractCall): Promise<unknown>;
  /** Called as the deployment progresses, for logging. */
  onDeployed?(contractName: string, address: string): void;
  onNote?(message: string): void;
};

/** Addresses of the deployed mock stack. */
export type DeployedMockAddresses = {
  MockCoFHEAddressBook: `0x${string}`;
  TaskManagerLib: `0x${string}`;
  MockTaskManager: `0x${string}`;
  MockACL: `0x${string}`;
  ACPTimestampRevoker: `0x${string}`;
  ACPShareRegistry: `0x${string}`;
  MockZkVerifier: `0x${string}`;
  MockThresholdNetwork: `0x${string}`;
};

/**
 * Deploys the whole mock stack to a local chain.
 *
 * Every contract goes to a fixed address by setting its code there. The wiring between them is
 * not done here: `MockTaskManager.MOCK_initialize` and `MockACL.MOCK_initialize` configure
 * themselves (roles, ACL, security zones, signers, the ACP contracts), so the Foundry plugin,
 * which cannot run this function, ends up with the same stack from the same two calls.
 */
export async function deployMockStack(
  host: MockDeployHost,
  options: { logMocks?: boolean } = {}
): Promise<DeployedMockAddresses> {
  const place = async (contractName: string, address: string, libraries: Record<string, string> = {}) => {
    const { deployedBytecode, deployedLinkReferences } = await host.readArtifact(contractName);
    await host.setCode(address, linkBytecode(deployedBytecode, deployedLinkReferences, libraries));
    host.onDeployed?.(contractName, address);
  };

  const addressBook = MockCoFHEAddressBookArtifact.fixedAddress;
  const taskManagerLib = TaskManagerLibArtifact.fixedAddress;
  const taskManager = MockTaskManagerArtifact.fixedAddress;
  const acl = MockACLArtifact.fixedAddress;
  const zkVerifier = MockZkVerifierArtifact.fixedAddress;
  const thresholdNetwork = MockThresholdNetworkArtifact.fixedAddress;

  // The address book FHE.sol resolves the TaskManager through
  await place('MockCoFHEAddressBook', addressBook);

  // MockTaskManager inherits the real TaskManager, which delegates to the TaskManagerLib library.
  // Initializing it also registers it in the address book.
  await place('TaskManagerLib', taskManagerLib);
  await place('MockTaskManager', taskManager, { TaskManagerLib: taskManagerLib });
  await host.write({
    address: taskManager,
    abi: MockTaskManagerArtifact.abi,
    functionName: 'MOCK_initialize',
    args: [host.admin],
  });
  host.onNote?.('TaskManager initialized and registered in CoFHEAddressBook');

  // MockACL is the real ACL. Initializing it also deploys and registers the two ACP contracts.
  await place('MockACL', acl);
  await host.write({
    address: acl,
    abi: MockACLArtifact.abi,
    functionName: 'MOCK_initialize',
    args: [host.admin, taskManager],
  });
  const acpRevoker = (await host.read({
    address: acl,
    abi: MockACLArtifact.abi,
    functionName: 'defaultRevokerContract',
    args: [],
  })) as `0x${string}`;
  host.onDeployed?.('ACPTimestampRevoker', acpRevoker);
  const acpShareRegistry = (await host.read({
    address: acl,
    abi: MockACLArtifact.abi,
    functionName: 'shareRegistry',
    args: [],
  })) as `0x${string}`;
  host.onDeployed?.('ACPShareRegistry', acpShareRegistry);

  // The mock ZK verifier's signer sends transactions, so it needs a balance. The task manager was
  // just configured with it.
  const zkVerifierSigner = (await host.read({
    address: taskManager,
    abi: MockTaskManagerArtifact.abi,
    functionName: 'verifierSigner',
    args: [],
  })) as string;
  await host.setBalance(zkVerifierSigner, BigInt('10000000000000000000'));
  host.onNote?.(`ZkVerifier signer (${zkVerifierSigner}) funded`);

  await place('MockZkVerifier', zkVerifier);

  await place('MockThresholdNetwork', thresholdNetwork);
  await host.write({
    address: thresholdNetwork,
    abi: MockThresholdNetworkArtifact.abi,
    functionName: 'initialize',
    args: [taskManager, acl],
  });

  // The task manager's code is set directly, so its `logOps = true` initializer never runs and
  // logging starts off.
  if (options.logMocks) {
    await host.write({
      address: taskManager,
      abi: MockTaskManagerArtifact.abi,
      functionName: 'setLogOps',
      args: [true],
    });
    host.onNote?.('FHE operation logs enabled');
  }

  return {
    MockCoFHEAddressBook: addressBook as `0x${string}`,
    TaskManagerLib: taskManagerLib as `0x${string}`,
    MockTaskManager: taskManager as `0x${string}`,
    MockACL: acl as `0x${string}`,
    ACPTimestampRevoker: acpRevoker,
    ACPShareRegistry: acpShareRegistry,
    MockZkVerifier: zkVerifier as `0x${string}`,
    MockThresholdNetwork: thresholdNetwork as `0x${string}`,
  };
}

import { MOCKS_TASK_MANAGER_ADDRESS, MOCKS_ZK_VERIFIER_ADDRESS } from '@cofhe/sdk';
import { expect } from 'chai';
import { Contract, ethers } from 'ethers';
import { type HardhatEthersProvider } from '@nomicfoundation/hardhat-ethers/internal/hardhat-ethers-provider';
import type { MockArtifact } from '@cofhe/mock-contracts';
import type { HardhatRuntimeEnvironment } from 'hardhat/types';

// Deployment utils

/// Deploys a mock contract from a pre-built artifact from the mock-contracts package.
/// ABI and bytecode are sourced from Hardhat's artifact registry (populated during compilation)
/// so that Hardhat can decode reverts and trace calls against these contracts.
/// If the mock contract should be deployed to a fixed address, `hardhat_setCode` is used.
/// Otherwise, ethers.js deploys it to a normal address.
type LinkReferences = Record<string, Record<string, { start: number; length: number }[]>>;

/**
 * Fills the library placeholders in a compiled contract's bytecode. MockTaskManager inherits the
 * real TaskManager, which calls the external TaskManagerLib, so its bytecode is not usable until
 * the address of that library is written into it.
 */
const linkBytecode = (bytecode: string, linkReferences: LinkReferences, libraries: Record<string, string>) => {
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
};

/**
 * @param libraries Addresses of the libraries the contract is linked against, by library name.
 */
export const deployMockContractFromArtifact = async (
  hre: HardhatRuntimeEnvironment,
  artifact: MockArtifact,
  constructorArgs: readonly unknown[] = [],
  libraries: Record<string, string> = {}
) => {
  const hardhatArtifact = await hre.artifacts.readArtifact(artifact.contractName);

  if (artifact.isFixed) {
    const code = linkBytecode(hardhatArtifact.deployedBytecode, hardhatArtifact.deployedLinkReferences, libraries);
    await hre.network.provider.send('hardhat_setCode', [artifact.fixedAddress, code]);
    return hre.ethers.getContractAt(hardhatArtifact.abi, artifact.fixedAddress);
  }

  const [signer] = await hre.ethers.getSigners();
  const bytecode = linkBytecode(hardhatArtifact.bytecode, hardhatArtifact.linkReferences, libraries);
  const factory = new hre.ethers.ContractFactory(hardhatArtifact.abi, bytecode, signer);
  const contract = await factory.deploy(...constructorArgs);
  await contract.waitForDeployment();
  return contract as Contract;
};

export const getFixedMockContract = async (hre: HardhatRuntimeEnvironment, artifact: MockArtifact) => {
  if (!artifact.isFixed) {
    throw new Error('Artifact is not fixed');
  }
  const hardhatArtifact = await hre.artifacts.readArtifact(artifact.contractName);
  return hre.ethers.getContractAt(hardhatArtifact.abi, artifact.fixedAddress);
};

// Testing utils

const mock_checkIsTestnet = async (fnName: string, provider: HardhatEthersProvider | ethers.JsonRpcProvider) => {
  // Testnet is checked by testing if MockZkVerifier is deployed

  // Get bytecode at ZK_VERIFIER_ADDRESS
  const bytecode = await provider.getCode(MOCKS_ZK_VERIFIER_ADDRESS);

  // provider.getCode() (eth_getCode) returns the string "0x" -- never a zero-length string --
  // when there is no contract deployed at the address, so a real "no bytecode" check must
  // compare against that, not against string length 0.
  const isTestnet = !bytecode || bytecode.length <= 2;

  // Log if we are on a testnet
  if (isTestnet) {
    console.log(`${fnName} - skipped on non-testnet chain`);
  }

  return isTestnet;
};

export const mock_getPlaintext = async (
  provider: HardhatEthersProvider | ethers.JsonRpcProvider,
  ctHash: bigint | string
) => {
  // Skip with log if called on a non-testnet chain
  if (await mock_checkIsTestnet(mock_getPlaintext.name, provider)) return;

  // Connect to MockTaskManager
  const taskManager = new ethers.Contract(
    MOCKS_TASK_MANAGER_ADDRESS,
    ['function mockStorage(uint256) view returns (uint256)'],
    provider
  );

  // Fetch the plaintext
  const plaintext = await taskManager.mockStorage(BigInt(ctHash));

  return plaintext;
};

export const mock_getPlaintextExists = async (
  provider: HardhatEthersProvider | ethers.JsonRpcProvider,
  ctHash: bigint | string
) => {
  // Skip with log if called on a non-testnet chain
  if (await mock_checkIsTestnet(mock_getPlaintextExists.name, provider)) return;

  // Connect to MockTaskManager
  const taskManager = new ethers.Contract(
    MOCKS_TASK_MANAGER_ADDRESS,
    ['function inMockStorage(uint256) view returns (bool)'],
    provider
  );

  // Fetch the plaintext exists
  const plaintextExists = await taskManager.inMockStorage(BigInt(ctHash));

  return plaintextExists;
};

export const mock_expectPlaintext = async (
  provider: HardhatEthersProvider | ethers.JsonRpcProvider,
  ctHash: bigint | string,
  expectedValue: bigint
) => {
  // Skip with log if called on a non-testnet chain
  if (await mock_checkIsTestnet(mock_expectPlaintext.name, provider)) return;

  // Expect the plaintext to exist
  const plaintextExists = await mock_getPlaintextExists(provider, ctHash);
  expect(plaintextExists).equal(true, 'Plaintext does not exist');

  // Expect the plaintext to have the expected value
  const plaintext = await mock_getPlaintext(provider, ctHash);
  expect(plaintext).equal(expectedValue, 'Plaintext value is incorrect');
};

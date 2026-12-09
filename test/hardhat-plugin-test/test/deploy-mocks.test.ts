import hre from 'hardhat';
import { expect } from 'chai';
import {
  COFHE_ADDRESS_BOOK_ADDRESS,
  TASK_MANAGER_ID,
  MOCKS_TASK_MANAGER_ADDRESS,
  MOCKS_ZK_VERIFIER_ADDRESS,
  MOCKS_THRESHOLD_NETWORK_ADDRESS,
} from '@cofhe/sdk';

/** True when there is contract code at the mock's address. */
const hasCode = async (contract: { getAddress(): Promise<string> }) =>
  (await hre.ethers.provider.getCode(await contract.getAddress())) !== '0x';

describe('Deploy Mocks Task', () => {
  it('should deploy mock contracts', async () => {
    // TASK MANAGER

    const taskManagerFromCofhesdk = await hre.cofhe.mocks.getMockTaskManager();
    expect(await hasCode(taskManagerFromCofhesdk)).to.be.true;
    expect(await taskManagerFromCofhesdk.getAddress()).to.be.equal(MOCKS_TASK_MANAGER_ADDRESS);

    // ADDRESS BOOK

    const addressBookFromCofhesdk = await hre.cofhe.mocks.getMockCoFHEAddressBook();
    expect(await hasCode(addressBookFromCofhesdk)).to.be.true;
    expect(await addressBookFromCofhesdk.getAddress()).to.be.equal(COFHE_ADDRESS_BOOK_ADDRESS);
    expect(await addressBookFromCofhesdk.getTm(TASK_MANAGER_ID)).to.be.equal(MOCKS_TASK_MANAGER_ADDRESS);

    // ACL

    const aclFromCofhesdk = await hre.cofhe.mocks.getMockACL();
    const eip712domain = await aclFromCofhesdk.eip712Domain();
    const [fields, name, version, chainId, verifyingContract] = eip712domain;
    expect(name).to.equal('ACL');
    expect(version).to.equal('2');

    expect(await hasCode(aclFromCofhesdk)).to.be.true;
    expect(await aclFromCofhesdk.getAddress()).to.be.equal(await taskManagerFromCofhesdk.acl());
    expect(await aclFromCofhesdk.getTaskManagerAddress()).to.be.equal(MOCKS_TASK_MANAGER_ADDRESS);

    // ACP infrastructure addresses served by the ACL
    expect(await aclFromCofhesdk.defaultRevokerContract()).to.not.equal(hre.ethers.ZeroAddress);
    expect(await aclFromCofhesdk.shareRegistry()).to.not.equal(hre.ethers.ZeroAddress);

    // ZK VERIFIER

    const zkVerifierFromCofhesdk = await hre.cofhe.mocks.getMockZkVerifier();
    expect(await hasCode(zkVerifierFromCofhesdk)).to.be.true;
    expect(await zkVerifierFromCofhesdk.getAddress()).to.be.equal(MOCKS_ZK_VERIFIER_ADDRESS);

    // THRESHOLD NETWORK

    const thresholdNetworkFromCofhesdk = await hre.cofhe.mocks.getMockThresholdNetwork();
    expect(await hasCode(thresholdNetworkFromCofhesdk)).to.be.true;
    expect(await thresholdNetworkFromCofhesdk.getAddress()).to.be.equal(MOCKS_THRESHOLD_NETWORK_ADDRESS);

    const simpleTestFactory = await hre.ethers.getContractFactory('SharedSimpleTest');
    const simpleTest = await simpleTestFactory.deploy();
    await simpleTest.waitForDeployment();

    expect(await simpleTest.getAddress()).to.properAddress;
    expect(await hre.ethers.provider.getCode(await simpleTest.getAddress())).to.not.equal('0x');
  });
});

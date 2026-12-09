// SPDX-License-Identifier: MIT
pragma solidity >=0.8.25 <0.9.0;

// The fixed addresses and signers of the mock stack, in one place.
//
// These MUST equal the values in @cofhe/sdk (core/consts.ts): the SDK signs encrypted inputs and
// decrypt results with these keys and looks for the mocks at these addresses, whichever toolchain
// deployed them. The artifact build reads this file and fails on any difference, and on a signer
// address that is not the address of its key.

address constant MOCKS_TASK_MANAGER_ADDRESS = 0x0000000000000000000000000000000000005000;
address constant MOCKS_ZK_VERIFIER_ADDRESS = 0x0000000000000000000000000000000000005001;
address constant MOCKS_THRESHOLD_NETWORK_ADDRESS = 0x0000000000000000000000000000000000005002;

// The ACL is the real one. Compiled without the optimizer it is over the 24KB limit of a normal
// deployment, so its code is set at an address, like the task manager's.
address constant MOCKS_ACL_ADDRESS = 0x0000000000000000000000000000000000005003;

// The library the real TaskManager delegates to. MockTaskManager is linked against this address.
address constant MOCKS_TASK_MANAGER_LIB_ADDRESS = 0x0000000000000000000000000000000000005004;

// The key the SDK signs encrypted inputs with, in place of the ZK verifier. Its address is the
// task manager's `verifierSigner`.
address constant ZK_VERIFIER_SIGNER_ADDRESS = 0x6E12D8C87503D4287c294f2Fdef96ACd9DFf6bd2;
uint256 constant ZK_VERIFIER_SIGNER_PRIVATE_KEY = 0x6C8D7F768A6BB4AAFE85E8A2F5A9680355239C7E14646ED62B044E39DE154512;

// The key the SDK signs decrypt results with, in place of the threshold network. Its address is
// the task manager's `decryptResultSigner`.
address constant DECRYPT_RESULT_SIGNER_ADDRESS = 0x70997970C51812dc3A010C7d01b50e0d17dc79C8;
uint256 constant DECRYPT_RESULT_SIGNER_PRIVATE_KEY = 0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d;

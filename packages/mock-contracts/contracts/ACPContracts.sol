// SPDX-License-Identifier: MIT
pragma solidity >=0.8.25 <0.9.0;

// The ACP share registry and the default revoker are not mocked: the mock stack deploys the
// contracts published in @fhenixprotocol/cofhe-contracts. Nothing else here imports them, so this
// file pulls them into the build, which is what gives them an artifact.
import { ACPShareRegistry } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/ACPShareRegistry.sol';
import { ACPTimestampRevoker } from '@fhenixprotocol/cofhe-contracts/internal/host-chain/contracts/ACPTimestampRevoker.sol';

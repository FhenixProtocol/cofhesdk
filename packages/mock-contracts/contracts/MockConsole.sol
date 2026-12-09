// SPDX-License-Identifier: MIT
pragma solidity >=0.8.25 <0.9.0;

/// @notice `console.log(string)` for the mocks, without importing Hardhat's or forge-std's console.
/// @dev    Both runtimes print calls to this address. On any other chain it has no code, and the
///         call does nothing.
library MockConsole {
  address private constant CONSOLE_ADDRESS = 0x000000000000000000636F6e736F6c652e6c6f67;

  function log(string memory message) internal view {
    (bool ok, ) = CONSOLE_ADDRESS.staticcall(abi.encodeWithSignature('log(string)', message));
    ok;
  }
}

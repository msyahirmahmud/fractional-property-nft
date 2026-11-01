// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FractionalPropertyNFT} from "../FractionalPropertyNFT.sol";

/// @dev Test-only upgrade target: adds a view without touching storage layout.
/// It needs no initializer: V1's state is already initialized, and re-running parent
/// initializers here would be harmful (e.g. __Pausable_init would unpause a paused contract).
/// @custom:oz-upgrades-from FractionalPropertyNFT
/// @custom:oz-upgrades-unsafe-allow missing-initializer
contract FractionalPropertyNFTV2 is FractionalPropertyNFT {
    function version() external pure returns (string memory) {
        return "2";
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal interface the property token uses to check whether an address has passed KYC.
interface IKYCRegistry {
    function isVerified(address account) external view returns (bool);
}

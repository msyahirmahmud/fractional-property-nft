// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IKYCRegistry} from "./IKYCRegistry.sol";

/// @title KYCRegistry
/// @notice On-chain allowlist of addresses that passed off-chain identity checks.
/// Only the verification outcome is stored on-chain, never personal data.
contract KYCRegistry is AccessControl, IKYCRegistry {
    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");

    mapping(address account => bool) private _verified;

    event VerificationUpdated(address indexed account, bool verified, address indexed verifier);

    error ZeroAddress();

    constructor(address admin) {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(VERIFIER_ROLE, admin);
    }

    function setVerified(address account, bool verified) external onlyRole(VERIFIER_ROLE) {
        if (account == address(0)) revert ZeroAddress();
        _verified[account] = verified;
        emit VerificationUpdated(account, verified, msg.sender);
    }

    function isVerified(address account) external view returns (bool) {
        return _verified[account];
    }
}

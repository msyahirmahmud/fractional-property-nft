// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ERC1155Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC1155/ERC1155Upgradeable.sol";
import {ERC1155SupplyUpgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC1155/extensions/ERC1155SupplyUpgradeable.sol";
import {ERC1155URIStorageUpgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC1155/extensions/ERC1155URIStorageUpgradeable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {IKYCRegistry} from "./IKYCRegistry.sol";

/// @title FractionalPropertyNFT
/// @notice Each token id represents one property, split into a fixed number of shares.
/// KYC-verified buyers purchase shares at a fixed price; shares can only move between
/// verified holders. Deployed behind a UUPS proxy so the logic can be upgraded without
/// migrating balances.
contract FractionalPropertyNFT is
    Initializable,
    ERC1155Upgradeable,
    ERC1155SupplyUpgradeable,
    ERC1155URIStorageUpgradeable,
    AccessControlUpgradeable,
    PausableUpgradeable,
    UUPSUpgradeable,
    ReentrancyGuardTransient
{
    bytes32 public constant PROPERTY_MANAGER_ROLE = keccak256("PROPERTY_MANAGER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    struct Property {
        uint256 maxShares;
        uint256 pricePerShare; // in wei
        bool active; // open for primary sale
    }

    IKYCRegistry public kycRegistry;
    mapping(uint256 propertyId => Property) private _properties;

    event PropertyListed(uint256 indexed propertyId, uint256 maxShares, uint256 pricePerShare, string tokenURI);
    event PropertySaleStatusChanged(uint256 indexed propertyId, bool active);
    event SharesPurchased(uint256 indexed propertyId, address indexed buyer, uint256 amount, uint256 paid);
    event KYCRegistryUpdated(address indexed registry);
    event ProceedsWithdrawn(address indexed to, uint256 amount);

    error ZeroAddress();
    error PropertyAlreadyListed(uint256 propertyId);
    error PropertyNotListed(uint256 propertyId);
    error SaleNotActive(uint256 propertyId);
    error InvalidAmount();
    error InvalidShareConfig();
    error ExceedsMaxShares(uint256 propertyId, uint256 requested, uint256 available);
    error IncorrectPayment(uint256 expected, uint256 received);
    error NotKYCVerified(address account);
    error WithdrawFailed();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, IKYCRegistry registry, string calldata baseURI) external initializer {
        if (admin == address(0) || address(registry) == address(0)) revert ZeroAddress();
        __ERC1155_init("");
        __ERC1155Supply_init();
        __ERC1155URIStorage_init();
        __AccessControl_init();
        __Pausable_init();

        _setBaseURI(baseURI);
        kycRegistry = registry;

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(PROPERTY_MANAGER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
    }

    // ---------------------------------------------------------------------
    // Property management
    // ---------------------------------------------------------------------

    function listProperty(
        uint256 propertyId,
        uint256 maxShares,
        uint256 pricePerShare,
        string calldata tokenURI
    ) external onlyRole(PROPERTY_MANAGER_ROLE) {
        if (_properties[propertyId].maxShares != 0) revert PropertyAlreadyListed(propertyId);
        if (maxShares == 0 || pricePerShare == 0) revert InvalidShareConfig();

        _properties[propertyId] = Property({maxShares: maxShares, pricePerShare: pricePerShare, active: true});
        _setURI(propertyId, tokenURI);
        emit PropertyListed(propertyId, maxShares, pricePerShare, tokenURI);
    }

    function setSaleActive(uint256 propertyId, bool active) external onlyRole(PROPERTY_MANAGER_ROLE) {
        if (_properties[propertyId].maxShares == 0) revert PropertyNotListed(propertyId);
        _properties[propertyId].active = active;
        emit PropertySaleStatusChanged(propertyId, active);
    }

    function setKYCRegistry(IKYCRegistry registry) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (address(registry) == address(0)) revert ZeroAddress();
        kycRegistry = registry;
        emit KYCRegistryUpdated(address(registry));
    }

    // ---------------------------------------------------------------------
    // Primary sale
    // ---------------------------------------------------------------------

    /// @notice Buy `amount` shares of a property. Requires the exact price and a KYC-verified caller.
    function buyShares(uint256 propertyId, uint256 amount) external payable whenNotPaused nonReentrant {
        Property memory property = _properties[propertyId];
        if (property.maxShares == 0) revert PropertyNotListed(propertyId);
        if (!property.active) revert SaleNotActive(propertyId);
        if (amount == 0) revert InvalidAmount();

        uint256 available = property.maxShares - totalSupply(propertyId);
        if (amount > available) revert ExceedsMaxShares(propertyId, amount, available);

        uint256 cost = property.pricePerShare * amount;
        if (msg.value != cost) revert IncorrectPayment(cost, msg.value);

        // KYC is enforced on the recipient inside _update
        _mint(msg.sender, propertyId, amount, "");
        emit SharesPurchased(propertyId, msg.sender, amount, cost);
    }

    function withdraw(address payable to) external onlyRole(DEFAULT_ADMIN_ROLE) nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        uint256 amount = address(this).balance;
        (bool ok, ) = to.call{value: amount}("");
        if (!ok) revert WithdrawFailed();
        emit ProceedsWithdrawn(to, amount);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function getProperty(uint256 propertyId) external view returns (Property memory) {
        return _properties[propertyId];
    }

    function availableShares(uint256 propertyId) external view returns (uint256) {
        return _properties[propertyId].maxShares - totalSupply(propertyId);
    }

    // ---------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}

    // ---------------------------------------------------------------------
    // Overrides
    // ---------------------------------------------------------------------

    /// @dev Compliance hook: every recipient of shares (mint or transfer) must be KYC-verified,
    /// and transfers stop while the contract is paused.
    function _update(
        address from,
        address to,
        uint256[] memory ids,
        uint256[] memory values
    ) internal override(ERC1155Upgradeable, ERC1155SupplyUpgradeable) whenNotPaused {
        if (to != address(0) && !kycRegistry.isVerified(to)) revert NotKYCVerified(to);
        super._update(from, to, ids, values);
    }

    function uri(
        uint256 tokenId
    ) public view override(ERC1155Upgradeable, ERC1155URIStorageUpgradeable) returns (string memory) {
        return super.uri(tokenId);
    }

    function supportsInterface(
        bytes4 interfaceId
    ) public view override(ERC1155Upgradeable, AccessControlUpgradeable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}

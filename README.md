# Fractional Property NFT

[![CI](https://github.com/msyahirmahmud/fractional-property-nft/actions/workflows/ci.yml/badge.svg)](https://github.com/msyahirmahmud/fractional-property-nft/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

UUPS-upgradeable ERC-1155 contracts for **fractional, KYC-gated property ownership**. Each token id is one property split into a fixed number of shares; verified buyers purchase shares at a fixed price, and shares can only move between verified holders.

Built with Solidity 0.8.28, OpenZeppelin Contracts 5.6 (upgradeable) and Hardhat.

> A reference implementation of patterns I use in production tokenization work, written from scratch for this repository. **It has not been audited.** Don't use it with real funds without a professional review.

## Contracts

| Contract | Purpose |
|---|---|
| `FractionalPropertyNFT` | ERC-1155 share token behind a UUPS proxy: listing, primary sale, compliance checks, pausing, withdrawals |
| `KYCRegistry` | On-chain allowlist of verified addresses. Stores only the verification result, never personal data |

## Live on Sepolia

Deployed to the Sepolia testnet, with the source verified on Sourcify.

| Contract | Address | Verified source |
|---|---|---|
| `FractionalPropertyNFT` (proxy, use this one) | [`0xCEF09765864Cc56467A9da21e627c972288119F2`](https://sepolia.etherscan.io/address/0xCEF09765864Cc56467A9da21e627c972288119F2) | [Exact match](https://repo.sourcify.dev/11155111/0xCEF09765864Cc56467A9da21e627c972288119F2) |
| `FractionalPropertyNFT` (implementation) | [`0x526cD496D12f027DA740fA5Ff49735D948bfea95`](https://sepolia.etherscan.io/address/0x526cD496D12f027DA740fA5Ff49735D948bfea95) | [Exact match](https://repo.sourcify.dev/11155111/0x526cD496D12f027DA740fA5Ff49735D948bfea95) |
| `KYCRegistry` | [`0x632004F2CEc702c5CBf11b42a2510aac21619dC7`](https://sepolia.etherscan.io/address/0x632004F2CEc702c5CBf11b42a2510aac21619dC7) | [Exact match](https://repo.sourcify.dev/11155111/0x632004F2CEc702c5CBf11b42a2510aac21619dC7) |

A sample property (token id 1) is listed there: 1,000 shares at 0.00001 test ETH each. It is a demo, not a real property, and the buyer is the deployer's own test wallet.

| Step | Transaction |
|---|---|
| List the property | [`0x89a9e3c2…891141`](https://sepolia.etherscan.io/tx/0x89a9e3c207dbd9acf1c377a86defe1a98f6e1f602f0c1d53a6fad59f24891141) |
| Verify the buyer in the KYC registry | [`0xab78492c…adb858`](https://sepolia.etherscan.io/tx/0xab78492ca670512becb076ee431c40ce11bf37e345e785b2ea146eb6b8adb858) |
| Buy 5 shares | [`0xa6a616c1…5a194f`](https://sepolia.etherscan.io/tx/0xa6a616c1a6ba26c8e998534a9ff417edb215b56eb2f5f653abb6e496935a194f) |

## Design decisions

- **UUPS proxy, role-gated upgrades.** Upgrade logic lives in the implementation and `_authorizeUpgrade` requires `UPGRADER_ROLE`, so upgrades can't happen through an unguarded admin path. The implementation constructor calls `_disableInitializers()` so it can't be initialized directly.
- **Compliance in one place.** KYC is enforced in the ERC-1155 `_update` hook, which covers minting *and* every transfer, including batch transfers, so there's no path around it.
- **Separate roles** for property management, pausing, upgrades and treasury (`DEFAULT_ADMIN_ROLE`), so each can be handed to a different key or multisig.
- **Supply is enforced on-chain** with `ERC1155Supply`; buyers must pay the exact price, so there are no refunds to get wrong.
- **Reentrancy protection** via `ReentrancyGuardTransient` (EIP-1153 transient storage), which needs no constructor or storage slot and is therefore proxy-safe.
- **Custom errors** with arguments instead of revert strings, for cheaper reverts and clearer failures.
- **Upgrade safety is tested**: an upgrade to a V2 implementation keeps balances and property data, and only the upgrader role can perform it. The OpenZeppelin Upgrades plugin validates storage layout on every deployment.

## Getting started

```bash
npm install
npx hardhat compile
npx hardhat test       # 19 tests
npx hardhat coverage
npx hardhat run scripts/deploy.js   # local Hardhat network
```

To deploy to Sepolia:

```bash
npm run wallet:create     # new throwaway deployer, key saved to .env (git-ignored)
# send a little Sepolia ETH to the printed address, then:
npm run deploy:sepolia    # deploys and records the addresses in deployments/sepolia.json
npm run verify:sepolia    # publishes the source on Sourcify
npm run demo:sepolia      # lists a sample property and buys 5 shares
```

## Test coverage

| File | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| FractionalPropertyNFT.sol | 100% | 90.7% | 100% | 100% |
| KYCRegistry.sol | 100% | 100% | 100% | 100% |
| **All files** | **100%** | **91.7%** | **100%** | **100%** |

Tests cover listing, purchases, every revert path (unverified buyer, wrong payment, oversell, closed or unlisted sale), transfer compliance including revoked verification, pausing, withdrawals, registry rotation, role checks and upgrades. CI runs the full suite and coverage on every push.

## License

MIT

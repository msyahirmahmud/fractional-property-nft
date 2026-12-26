require("@nomicfoundation/hardhat-toolbox");
require("@openzeppelin/hardhat-upgrades");

// Testnet settings come from a local, git-ignored .env file (see .env.example)
try {
  process.loadEnvFile();
} catch {
  // No .env: compiling, testing and local deployment don't need one
}

const { SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY, ETHERSCAN_API_KEY } = process.env;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      // ReentrancyGuardTransient uses transient storage (EIP-1153)
      evmVersion: "cancun",
    },
  },
  networks: {
    sepolia: {
      url: SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com",
      chainId: 11155111,
      gasMultiplier: 1.2, // buffer over the node's estimate
      accounts: DEPLOYER_PRIVATE_KEY ? [DEPLOYER_PRIVATE_KEY] : [],
    },
  },
  // Blockscout needs no API key; Etherscan is used as well when a key is set
  etherscan: { enabled: Boolean(ETHERSCAN_API_KEY), apiKey: ETHERSCAN_API_KEY || "" },
  blockscout: { enabled: true },
  sourcify: { enabled: false },
};

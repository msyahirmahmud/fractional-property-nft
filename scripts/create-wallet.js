// Creates a throwaway testnet deployer and saves its key to .env (git-ignored, owner-readable only).
// Prints the address, never the key. Refuses to replace an existing .env.
const { writeFileSync } = require("node:fs");
const { Wallet } = require("ethers");

const wallet = Wallet.createRandom();
try {
  writeFileSync(".env", `# Testnet only. Never send real funds to this wallet.\nDEPLOYER_PRIVATE_KEY=${wallet.privateKey}\n`, {
    flag: "wx",
    mode: 0o600,
  });
  console.log("Deployer address:", wallet.address);
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.error(".env already exists, nothing was changed.");
  process.exitCode = 1;
}

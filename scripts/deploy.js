const { mkdirSync, writeFileSync } = require("node:fs");
const { ethers, network, upgrades } = require("hardhat");

// The three deployments used about 22M gas in live Sepolia estimates (December 2026), plus headroom.
// Local estimates are far lower, so the required balance is worked out from the live fee.
const GAS_BUDGET = 35_000_000n;

// Deploys the KYC registry and the UUPS proxy. Works on the local Hardhat network out of the box;
// for Sepolia, fund the deployer in .env and pass --network sepolia. Testnet addresses are saved to
// deployments/<network>.json, which scripts/verify.js reads.
async function main() {
  const live = network.name !== "hardhat" && network.name !== "localhost";
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No deployer: set DEPLOYER_PRIVATE_KEY in .env (npm run wallet:create)");

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("Network:", network.name);
  console.log("Deployer:", deployer.address, `(${ethers.formatEther(balance)} ETH)`);
  if (live) {
    const { maxFeePerGas, gasPrice } = await ethers.provider.getFeeData();
    const needed = GAS_BUDGET * (maxFeePerGas ?? gasPrice);
    if (balance === 0n || balance < needed) {
      throw new Error(`Needs at least ${ethers.formatEther(needed)} ${network.name} ETH. Send some to ${deployer.address} first`);
    }
  }

  const confirmations = live ? 2 : 1;
  const kyc = await ethers.deployContract("KYCRegistry", [deployer.address]);
  await kyc.deploymentTransaction().wait(confirmations);
  const kycRegistry = await kyc.getAddress();
  console.log("KYCRegistry:", kycRegistry);

  const Token = await ethers.getContractFactory("FractionalPropertyNFT");
  const token = await upgrades.deployProxy(
    Token,
    [deployer.address, kycRegistry, process.env.BASE_URI || "ipfs://"],
    { kind: "uups" }
  );
  const receipt = await token.deploymentTransaction().wait(confirmations);
  const proxy = await token.getAddress();
  const implementation = await upgrades.erc1967.getImplementationAddress(proxy);
  console.log("FractionalPropertyNFT proxy:", proxy);
  console.log("Implementation:", implementation);

  // Read the state back, so a wrong setup fails here and not at the first purchase
  const upgrader = await token.UPGRADER_ROLE();
  if ((await token.kycRegistry()) !== kycRegistry) throw new Error("Proxy points at the wrong KYC registry");
  if (!(await token.hasRole(upgrader, deployer.address))) throw new Error("Deployer is missing UPGRADER_ROLE");

  if (live) {
    mkdirSync("deployments", { recursive: true });
    const record = { network: network.name, deployer: deployer.address, block: receipt.blockNumber, kycRegistry, proxy, implementation };
    writeFileSync(`deployments/${network.name}.json`, JSON.stringify(record, null, 2) + "\n");
    console.log(`Saved deployments/${network.name}.json`);
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});

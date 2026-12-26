const { readFileSync } = require("node:fs");
const { network, run } = require("hardhat");

// Publishes the source of the addresses in deployments/<network>.json to the block explorers
async function main() {
  const { deployer, kycRegistry, implementation } = JSON.parse(readFileSync(`deployments/${network.name}.json`, "utf8"));
  await run("verify:verify", { address: kycRegistry, constructorArguments: [deployer], contract: "contracts/KYCRegistry.sol:KYCRegistry" });
  await run("verify:verify", { address: implementation, constructorArguments: [], contract: "contracts/FractionalPropertyNFT.sol:FractionalPropertyNFT" });
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});

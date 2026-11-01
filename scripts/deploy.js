const { ethers, upgrades } = require("hardhat");

// Deploys the KYC registry and the UUPS proxy. Works on the local Hardhat network out of the box;
// for a testnet, set SEPOLIA_RPC_URL and DEPLOYER_PRIVATE_KEY and pass --network sepolia.
async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);

  const kyc = await ethers.deployContract("KYCRegistry", [deployer.address]);
  await kyc.waitForDeployment();
  console.log("KYCRegistry:", await kyc.getAddress());

  const Token = await ethers.getContractFactory("FractionalPropertyNFT");
  const token = await upgrades.deployProxy(
    Token,
    [deployer.address, await kyc.getAddress(), process.env.BASE_URI ?? "ipfs://"],
    { kind: "uups" }
  );
  await token.waitForDeployment();
  console.log("FractionalPropertyNFT proxy:", await token.getAddress());
  console.log("Implementation:", await upgrades.erc1967.getImplementationAddress(await token.getAddress()));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

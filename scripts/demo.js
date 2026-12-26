const { readFileSync } = require("node:fs");
const { ethers, network } = require("hardhat");

const PROPERTY_ID = 1n;
const MAX_SHARES = 1_000n;
const PRICE_PER_SHARE = ethers.parseEther("0.00001");
const SHARES_TO_BUY = 5n;
// The metadata JSON is encoded inside this CID (identity hash), so it needs no pinning.
// The contract's base URI adds "ipfs://".
const TOKEN_URI = "bafkqaxd3ejxgc3lfei5ceu3bnvygyzjakbzg64dfoj2hsibdgercyitemvzwg4tjob2gs33oei5cevdfon2g4zluebsgk3lpfyqe433uebqsa4tfmfwca4dsn5ygk4tupeqg64ramfxca33gmzsxelrcpu";

async function send(label, transaction) {
  const receipt = await (await transaction).wait(network.name === "sepolia" ? 2 : 1);
  console.log(`${label}: ${receipt.hash}`);
}

// Lists a sample property and buys a few shares on the contracts in deployments/<network>.json.
// Steps that are already done are skipped, so it is safe to run again.
async function main() {
  const { kycRegistry, proxy } = JSON.parse(readFileSync(`deployments/${network.name}.json`, "utf8"));
  const [account] = await ethers.getSigners();
  if (!account) throw new Error("No account: set DEPLOYER_PRIVATE_KEY in .env");
  const kyc = await ethers.getContractAt("KYCRegistry", kycRegistry);
  const token = await ethers.getContractAt("FractionalPropertyNFT", proxy);

  if ((await token.getProperty(PROPERTY_ID)).maxShares === 0n) {
    await send("List property", token.listProperty(PROPERTY_ID, MAX_SHARES, PRICE_PER_SHARE, TOKEN_URI));
  }
  if (!(await kyc.isVerified(account.address))) {
    await send("Verify buyer", kyc.setVerified(account.address, true));
  }
  if ((await token.balanceOf(account.address, PROPERTY_ID)) === 0n) {
    const { pricePerShare } = await token.getProperty(PROPERTY_ID);
    await send("Buy shares", token.buyShares(PROPERTY_ID, SHARES_TO_BUY, { value: pricePerShare * SHARES_TO_BUY }));
  }

  const property = await token.getProperty(PROPERTY_ID);
  console.log("Property:", await token.uri(PROPERTY_ID));
  console.log(`Shares: ${await token.balanceOf(account.address, PROPERTY_ID)} held, ${await token.availableShares(PROPERTY_ID)} of ${property.maxShares} available`);
  console.log("Contract balance:", ethers.formatEther(await ethers.provider.getBalance(proxy)), "ETH");
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});

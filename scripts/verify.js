const { readFileSync } = require("node:fs");
const { artifacts, network, run } = require("hardhat");
// hardhat-upgrades deploys this prebuilt proxy, so its source comes from the plugin and not from contracts/
const proxyBuildInfo = require("@openzeppelin/upgrades-core/artifacts/build-info-v5.json");

const API = "https://sourcify.dev/server/v2";
const PROXY = "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy";

async function request(path, options) {
  const response = await fetch(`${API}${path}`, { ...options, signal: AbortSignal.timeout(30_000) });
  return { status: response.status, body: await response.json() };
}

async function verifyOnSourcify(chainId, address, contractIdentifier, buildInfo) {
  const { status, body } = await request(`/verify/${chainId}/${address}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stdJsonInput: buildInfo.input, compilerVersion: buildInfo.solcLongVersion, contractIdentifier }),
  });
  // 409 means it is already verified, which the lookup below confirms
  if (status !== 202 && status !== 409) throw new Error(`${contractIdentifier}: ${body.message ?? status}`);

  for (let attempt = 0; body.verificationId && attempt < 20; attempt++) {
    const { body: job } = await request(`/verify/${body.verificationId}`);
    if (job.error) throw new Error(`${contractIdentifier}: ${job.error.message}`);
    if (job.isJobCompleted) break;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }

  const { body: contract } = await request(`/contract/${chainId}/${address}`);
  if (!contract.match) throw new Error(`${contractIdentifier}: not verified`);
  console.log(`${contractIdentifier.split(":")[1]}: ${contract.match} https://repo.sourcify.dev/${chainId}/${address}`);
}

// Publishes the source of the addresses in deployments/<network>.json
async function main() {
  const { chainId } = network.config;
  const { deployer, kycRegistry, proxy, implementation } = JSON.parse(readFileSync(`deployments/${network.name}.json`, "utf8"));
  const contracts = [
    { address: kycRegistry, contract: "contracts/KYCRegistry.sol:KYCRegistry", constructorArguments: [deployer] },
    { address: implementation, contract: "contracts/FractionalPropertyNFT.sol:FractionalPropertyNFT", constructorArguments: [] },
  ];

  for (const { address, contract } of contracts) {
    await verifyOnSourcify(chainId, address, contract, await artifacts.getBuildInfo(contract));
  }
  await verifyOnSourcify(chainId, proxy, PROXY, proxyBuildInfo);

  if (process.env.ETHERSCAN_API_KEY) {
    for (const args of contracts) await run("verify:verify", args);
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});

const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const PROPERTY_ID = 1n;
const MAX_SHARES = 1_000n;
const PRICE = ethers.parseEther("0.01");
const BASE_URI = "ipfs://metadata/";

async function deployFixture() {
  const [admin, alice, bob, mallory] = await ethers.getSigners();

  const kyc = await ethers.deployContract("KYCRegistry", [admin.address]);
  await kyc.setVerified(alice.address, true);
  await kyc.setVerified(bob.address, true);

  const Token = await ethers.getContractFactory("FractionalPropertyNFT");
  const token = await upgrades.deployProxy(Token, [admin.address, await kyc.getAddress(), BASE_URI], {
    kind: "uups",
  });
  await token.listProperty(PROPERTY_ID, MAX_SHARES, PRICE, "property-1.json");

  return { token, kyc, admin, alice, bob, mallory };
}

describe("KYCRegistry", function () {
  it("lets verifiers set status and rejects others", async function () {
    const { kyc, alice, mallory } = await loadFixture(deployFixture);
    expect(await kyc.isVerified(alice.address)).to.equal(true);
    expect(await kyc.isVerified(mallory.address)).to.equal(false);
    await expect(kyc.connect(mallory).setVerified(mallory.address, true)).to.be.revertedWithCustomError(
      kyc,
      "AccessControlUnauthorizedAccount"
    );
  });

  it("rejects the zero address", async function () {
    const { kyc } = await loadFixture(deployFixture);
    await expect(kyc.setVerified(ethers.ZeroAddress, true)).to.be.revertedWithCustomError(kyc, "ZeroAddress");
    await expect(ethers.deployContract("KYCRegistry", [ethers.ZeroAddress])).to.be.revertedWithCustomError(
      kyc,
      "ZeroAddress"
    );
  });
});

describe("FractionalPropertyNFT", function () {
  describe("initialization", function () {
    it("sets roles, registry and token URI", async function () {
      const { token, kyc, admin } = await loadFixture(deployFixture);
      expect(await token.hasRole(await token.UPGRADER_ROLE(), admin.address)).to.equal(true);
      expect(await token.kycRegistry()).to.equal(await kyc.getAddress());
      expect(await token.uri(PROPERTY_ID)).to.equal(BASE_URI + "property-1.json");
    });

    it("cannot be initialized twice or with zero addresses", async function () {
      const { token, kyc, admin } = await loadFixture(deployFixture);
      await expect(token.initialize(admin.address, await kyc.getAddress(), "")).to.be.revertedWithCustomError(
        token,
        "InvalidInitialization"
      );
      const Token = await ethers.getContractFactory("FractionalPropertyNFT");
      await expect(
        upgrades.deployProxy(Token, [ethers.ZeroAddress, await kyc.getAddress(), ""], { kind: "uups" })
      ).to.be.revertedWithCustomError(token, "ZeroAddress");
    });
  });

  describe("listing", function () {
    it("stores the property and emits an event", async function () {
      const { token } = await loadFixture(deployFixture);
      await expect(token.listProperty(2n, 500n, PRICE, "property-2.json"))
        .to.emit(token, "PropertyListed")
        .withArgs(2n, 500n, PRICE, "property-2.json");
      const property = await token.getProperty(2n);
      expect(property.maxShares).to.equal(500n);
      expect(property.active).to.equal(true);
    });

    it("rejects duplicates, empty configs and non-managers", async function () {
      const { token, mallory } = await loadFixture(deployFixture);
      await expect(token.listProperty(PROPERTY_ID, 10n, PRICE, "x")).to.be.revertedWithCustomError(
        token,
        "PropertyAlreadyListed"
      );
      await expect(token.listProperty(3n, 0n, PRICE, "x")).to.be.revertedWithCustomError(token, "InvalidShareConfig");
      await expect(token.listProperty(3n, 10n, 0n, "x")).to.be.revertedWithCustomError(token, "InvalidShareConfig");
      await expect(token.connect(mallory).listProperty(3n, 10n, PRICE, "x")).to.be.revertedWithCustomError(
        token,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("buying shares", function () {
    it("mints shares to a verified buyer for the exact price", async function () {
      const { token, alice } = await loadFixture(deployFixture);
      await expect(token.connect(alice).buyShares(PROPERTY_ID, 10n, { value: PRICE * 10n }))
        .to.emit(token, "SharesPurchased")
        .withArgs(PROPERTY_ID, alice.address, 10n, PRICE * 10n);
      expect(await token.balanceOf(alice.address, PROPERTY_ID)).to.equal(10n);
      expect(await token.availableShares(PROPERTY_ID)).to.equal(MAX_SHARES - 10n);
    });

    it("rejects unverified buyers", async function () {
      const { token, mallory } = await loadFixture(deployFixture);
      await expect(token.connect(mallory).buyShares(PROPERTY_ID, 1n, { value: PRICE }))
        .to.be.revertedWithCustomError(token, "NotKYCVerified")
        .withArgs(mallory.address);
    });

    it("rejects wrong payment, zero amount and overselling", async function () {
      const { token, alice } = await loadFixture(deployFixture);
      await expect(token.connect(alice).buyShares(PROPERTY_ID, 2n, { value: PRICE }))
        .to.be.revertedWithCustomError(token, "IncorrectPayment")
        .withArgs(PRICE * 2n, PRICE);
      await expect(token.connect(alice).buyShares(PROPERTY_ID, 0n)).to.be.revertedWithCustomError(
        token,
        "InvalidAmount"
      );
      await expect(token.connect(alice).buyShares(PROPERTY_ID, MAX_SHARES + 1n, { value: PRICE * (MAX_SHARES + 1n) }))
        .to.be.revertedWithCustomError(token, "ExceedsMaxShares")
        .withArgs(PROPERTY_ID, MAX_SHARES + 1n, MAX_SHARES);
    });

    it("rejects unlisted properties and closed sales", async function () {
      const { token, alice } = await loadFixture(deployFixture);
      await expect(token.connect(alice).buyShares(99n, 1n, { value: PRICE })).to.be.revertedWithCustomError(
        token,
        "PropertyNotListed"
      );
      await expect(token.setSaleActive(PROPERTY_ID, false))
        .to.emit(token, "PropertySaleStatusChanged")
        .withArgs(PROPERTY_ID, false);
      await expect(token.connect(alice).buyShares(PROPERTY_ID, 1n, { value: PRICE })).to.be.revertedWithCustomError(
        token,
        "SaleNotActive"
      );
      await expect(token.setSaleActive(99n, true)).to.be.revertedWithCustomError(token, "PropertyNotListed");
    });
  });

  describe("transfers (compliance)", function () {
    it("allows transfers between verified holders only", async function () {
      const { token, alice, bob, mallory } = await loadFixture(deployFixture);
      await token.connect(alice).buyShares(PROPERTY_ID, 5n, { value: PRICE * 5n });

      await token.connect(alice).safeTransferFrom(alice.address, bob.address, PROPERTY_ID, 2n, "0x");
      expect(await token.balanceOf(bob.address, PROPERTY_ID)).to.equal(2n);

      await expect(
        token.connect(alice).safeTransferFrom(alice.address, mallory.address, PROPERTY_ID, 1n, "0x")
      ).to.be.revertedWithCustomError(token, "NotKYCVerified");
    });

    it("blocks transfers once a holder's verification is revoked downstream", async function () {
      const { token, kyc, alice, bob } = await loadFixture(deployFixture);
      await token.connect(alice).buyShares(PROPERTY_ID, 5n, { value: PRICE * 5n });
      await kyc.setVerified(bob.address, false);
      await expect(
        token.connect(alice).safeTransferFrom(alice.address, bob.address, PROPERTY_ID, 1n, "0x")
      ).to.be.revertedWithCustomError(token, "NotKYCVerified");
    });
  });

  describe("pausing", function () {
    it("stops sales and transfers while paused", async function () {
      const { token, alice, bob, mallory } = await loadFixture(deployFixture);
      await token.connect(alice).buyShares(PROPERTY_ID, 2n, { value: PRICE * 2n });
      await expect(token.connect(mallory).pause()).to.be.revertedWithCustomError(
        token,
        "AccessControlUnauthorizedAccount"
      );

      await token.pause();
      await expect(token.connect(alice).buyShares(PROPERTY_ID, 1n, { value: PRICE })).to.be.revertedWithCustomError(
        token,
        "EnforcedPause"
      );
      await expect(
        token.connect(alice).safeTransferFrom(alice.address, bob.address, PROPERTY_ID, 1n, "0x")
      ).to.be.revertedWithCustomError(token, "EnforcedPause");

      await token.unpause();
      await token.connect(alice).buyShares(PROPERTY_ID, 1n, { value: PRICE });
      expect(await token.balanceOf(alice.address, PROPERTY_ID)).to.equal(3n);
    });
  });

  describe("proceeds", function () {
    it("lets the admin withdraw sale proceeds", async function () {
      const { token, admin, alice, mallory } = await loadFixture(deployFixture);
      await token.connect(alice).buyShares(PROPERTY_ID, 10n, { value: PRICE * 10n });

      await expect(token.connect(mallory).withdraw(mallory.address)).to.be.revertedWithCustomError(
        token,
        "AccessControlUnauthorizedAccount"
      );
      await expect(token.withdraw(admin.address)).to.changeEtherBalances(
        [token, admin],
        [-(PRICE * 10n), PRICE * 10n]
      );
    });

    it("rejects the zero address and failed transfers", async function () {
      const { token, alice } = await loadFixture(deployFixture);
      await token.connect(alice).buyShares(PROPERTY_ID, 1n, { value: PRICE });
      await expect(token.withdraw(ethers.ZeroAddress)).to.be.revertedWithCustomError(token, "ZeroAddress");
      const rejecting = await ethers.deployContract("RejectingReceiver");
      await expect(token.withdraw(await rejecting.getAddress())).to.be.revertedWithCustomError(
        token,
        "WithdrawFailed"
      );
    });
  });

  describe("registry management", function () {
    it("lets the admin swap the KYC registry", async function () {
      const { token, admin, mallory } = await loadFixture(deployFixture);
      const next = await ethers.deployContract("KYCRegistry", [admin.address]);
      await expect(token.setKYCRegistry(await next.getAddress()))
        .to.emit(token, "KYCRegistryUpdated")
        .withArgs(await next.getAddress());
      await expect(token.setKYCRegistry(ethers.ZeroAddress)).to.be.revertedWithCustomError(token, "ZeroAddress");
      await expect(token.connect(mallory).setKYCRegistry(await next.getAddress())).to.be.revertedWithCustomError(
        token,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("upgrades", function () {
    it("upgrades in place and keeps balances and properties", async function () {
      const { token, alice } = await loadFixture(deployFixture);
      await token.connect(alice).buyShares(PROPERTY_ID, 7n, { value: PRICE * 7n });
      const proxyAddress = await token.getAddress();

      const V2 = await ethers.getContractFactory("FractionalPropertyNFTV2");
      const upgraded = await upgrades.upgradeProxy(proxyAddress, V2);

      expect(await upgraded.getAddress()).to.equal(proxyAddress);
      expect(await upgraded.version()).to.equal("2");
      expect(await upgraded.balanceOf(alice.address, PROPERTY_ID)).to.equal(7n);
      expect((await upgraded.getProperty(PROPERTY_ID)).maxShares).to.equal(MAX_SHARES);
    });

    it("only lets the upgrader role upgrade", async function () {
      const { token, mallory } = await loadFixture(deployFixture);
      const V2 = await ethers.getContractFactory("FractionalPropertyNFTV2", mallory);
      await expect(upgrades.upgradeProxy(await token.getAddress(), V2)).to.be.revertedWithCustomError(
        token,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  it("reports ERC-1155 and AccessControl interfaces", async function () {
    const { token } = await loadFixture(deployFixture);
    expect(await token.supportsInterface("0xd9b67a26")).to.equal(true); // ERC-1155
    expect(await token.supportsInterface("0x7965db0b")).to.equal(true); // AccessControl
  });
});

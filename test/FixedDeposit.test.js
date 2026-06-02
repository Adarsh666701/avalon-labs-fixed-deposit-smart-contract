const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("FixedDeposit Protocol", function () {
  let fixedDeposit;
  let owner, user1, user2, attacker;

  // Convenience: deposit durations in seconds
  const PERIOD_30  = 30  * 24 * 60 * 60;
  const PERIOD_90  = 90  * 24 * 60 * 60;
  const PERIOD_180 = 180 * 24 * 60 * 60;

  // Declared here so they are accessible to all tests
  let MIN_DEPOSIT;
  let ONE_ETH;

  beforeEach(async function () {
    // Environment Safe-Guard: Handles both Ethers v5 and Ethers v6 runtimes smoothly
    if (ethers.parseEther) {
      // Ethers v6 Syntax
      MIN_DEPOSIT = ethers.parseEther("0.01");
      ONE_ETH     = ethers.parseEther("1");
    } else if (ethers.utils && ethers.utils.parseEther) {
      // Ethers v5 Syntax Fallback
      MIN_DEPOSIT = ethers.utils.parseEther("0.01");
      ONE_ETH     = ethers.utils.parseEther("1");
    } else {
      throw new Error("Could not locate parseEther utility function in your Ethers installation.");
    }

    [owner, user1, user2, attacker] = await ethers.getSigners();

    const FixedDeposit = await ethers.getContractFactory("FixedDeposit");
    
    // Seed contract with 10 ETH reserve on deployment
    let deployValue;
    if (ethers.parseEther) {
      deployValue = ethers.parseEther("10");
    } else {
      deployValue = ethers.utils.parseEther("10");
    }

    fixedDeposit = await FixedDeposit.deploy({ value: deployValue });
    
    // Support both v5 (.deployed()) and v6 (.waitForDeployment()) frameworks
    if (fixedDeposit.waitForDeployment) {
      await fixedDeposit.waitForDeployment();
    } else {
      await fixedDeposit.deployed();
    }
  });

  // ─────────────────────────────────────────────────────────────────────
  // TEST 1 — Deployment & Initial State
  // ─────────────────────────────────────────────────────────────────────
  describe("Test 1: Deployment", function () {
    it("should set the correct owner", async function () {
      expect(await fixedDeposit.owner()).to.equal(owner.address);
    });

    it("should have correct constants", async function () {
      expect(await fixedDeposit.MIN_DEPOSIT()).to.equal(MIN_DEPOSIT);
      expect(await fixedDeposit.APR_30_DAYS()).to.equal(500);
      expect(await fixedDeposit.APR_90_DAYS()).to.equal(800);
      expect(await fixedDeposit.APR_180_DAYS()).to.equal(1200);
    });

    it("should start with zero total deposits", async function () {
      expect(await fixedDeposit.totalDeposits()).to.equal(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // TEST 2 — Valid Deposits
  // ─────────────────────────────────────────────────────────────────────
  describe("Test 2: Valid Deposits", function () {
    it("should accept a 30-day deposit and emit Deposited event", async function () {
      const tx = await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });

      await expect(tx)
        .to.emit(fixedDeposit, "Deposited")
        .withArgs(
          user1.address,
          0,                 // depositId
          ONE_ETH,
          BigInt(PERIOD_30),
          500n,              // APR bps
          BigInt(await time.latest()) + BigInt(PERIOD_30)
        );
    });

    it("should accept a 90-day deposit with correct APR", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_90, { value: ONE_ETH });
      const dep = await fixedDeposit.getDeposit(0);
      expect(dep.aprBps).to.equal(800n);
    });

    it("should accept a 180-day deposit with correct APR", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_180, { value: ONE_ETH });
      const dep = await fixedDeposit.getDeposit(0);
      expect(dep.aprBps).to.equal(1200n);
    });

    it("should track multiple deposits from the same user", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30,  { value: ONE_ETH });
      await fixedDeposit.connect(user1).deposit(PERIOD_90,  { value: ONE_ETH });
      await fixedDeposit.connect(user1).deposit(PERIOD_180, { value: ONE_ETH });

      const ids = await fixedDeposit.getUserDepositIds(user1.address);
      expect(ids.length).to.equal(3);
      expect(await fixedDeposit.totalDeposits()).to.equal(3);
    });

    it("should accept deposits from multiple users independently", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });
      await fixedDeposit.connect(user2).deposit(PERIOD_90, { value: ONE_ETH });

      const ids1 = await fixedDeposit.getUserDepositIds(user1.address);
      const ids2 = await fixedDeposit.getUserDepositIds(user2.address);

      expect(ids1.length).to.equal(1);
      expect(ids2.length).to.equal(1);
      expect(ids1[0]).to.not.equal(ids2[0]);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // TEST 3 — Deposit Validations
  // ─────────────────────────────────────────────────────────────────────
  describe("Test 3: Deposit Validations", function () {
    it("should revert if deposit amount is below minimum", async function () {
      let lowValue = ethers.parseEther ? ethers.parseEther("0.001") : ethers.utils.parseEther("0.001");
      await expect(
        fixedDeposit.connect(user1).deposit(PERIOD_30, {
          value: lowValue,
        })
      ).to.be.revertedWith("FixedDeposit: below minimum deposit");
    });

    it("should revert for an invalid lock duration", async function () {
      await expect(
        fixedDeposit.connect(user1).deposit(60 * 24 * 60 * 60, { value: ONE_ETH }) // 60 days - invalid
      ).to.be.revertedWith("FixedDeposit: invalid lock duration");
    });

    it("should accept exactly the minimum deposit amount", async function () {
      await expect(
        fixedDeposit.connect(user1).deposit(PERIOD_30, { value: MIN_DEPOSIT })
      ).to.not.be.reverted;
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // TEST 4 — Interest Calculation
  // ─────────────────────────────────────────────────────────────────────
  describe("Test 4: Interest Calculation", function () {
    it("should calculate correct interest for 30-day deposit", async function () {
      const principal = ethers.parseEther ? ethers.parseEther("1") : ethers.utils.parseEther("1");
      const interest = await fixedDeposit.calculateInterest(principal, 500, PERIOD_30);
      const expectedInterest = (BigInt(principal.toString()) * 500n * BigInt(PERIOD_30)) / (BigInt(365 * 24 * 60 * 60) * 10000n);
      expect(BigInt(interest.toString())).to.equal(expectedInterest);
    });

    it("should calculate correct interest for 90-day deposit", async function () {
      const principal = ethers.parseEther ? ethers.parseEther("1") : ethers.utils.parseEther("1");
      const interest = await fixedDeposit.calculateInterest(principal, 800, PERIOD_90);
      const expectedInterest = (BigInt(principal.toString()) * 800n * BigInt(PERIOD_90)) / (BigInt(365 * 24 * 60 * 60) * 10000n);
      expect(BigInt(interest.toString())).to.equal(expectedInterest);
    });

    it("should calculate correct interest for 180-day deposit", async function () {
      const principal = ethers.parseEther ? ethers.parseEther("1") : ethers.utils.parseEther("1");
      const interest = await fixedDeposit.calculateInterest(principal, 1200, PERIOD_180);
      const expectedInterest = (BigInt(principal.toString()) * 1200n * BigInt(PERIOD_180)) / (BigInt(365 * 24 * 60 * 60) * 10000n);
      expect(BigInt(interest.toString())).to.equal(expectedInterest);
    });

    it("getDeposit should return correct expectedTotal", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });
      const dep = await fixedDeposit.getDeposit(0);
      const interest = await fixedDeposit.calculateInterest(ONE_ETH, 500, PERIOD_30);
      expect(BigInt(dep.expectedTotal.toString())).to.equal(BigInt(ONE_ETH.toString()) + BigInt(interest.toString()));
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // TEST 5 — No Early Withdrawals
  // ─────────────────────────────────────────────────────────────────────
  describe("Test 5: No Early Withdrawals", function () {
    it("should revert withdrawal before maturity", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });

      await expect(
        fixedDeposit.connect(user1).withdraw(0)
      ).to.be.revertedWith("FixedDeposit: deposit not matured");
    });

    

    it("isMatured should return false before maturity", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });
      expect(await fixedDeposit.isMatured(0)).to.be.false;
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // TEST 6 — Successful Withdrawal After Maturity
  // ─────────────────────────────────────────────────────────────────────
  describe("Test 6: Successful Withdrawal After Maturity", function () {
    it("should allow withdrawal exactly at maturity", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });

      await time.increase(PERIOD_30);

      expect(await fixedDeposit.isMatured(0)).to.be.true;
      await expect(fixedDeposit.connect(user1).withdraw(0)).to.not.be.reverted;
    });

    it("should transfer correct principal + interest on withdrawal", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });
      await time.increase(PERIOD_30);

      const interest = await fixedDeposit.calculateInterest(ONE_ETH, 500, PERIOD_30);
      const totalExpected = BigInt(ONE_ETH.toString()) + BigInt(interest.toString());

      await expect(
        fixedDeposit.connect(user1).withdraw(0)
      ).to.changeEtherBalance(user1, totalExpected);
    });

    it("should emit Withdrawn event with correct values", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });
      await time.increase(PERIOD_30);

      const interest = await fixedDeposit.calculateInterest(ONE_ETH, 500, PERIOD_30);
      const totalExpected = BigInt(ONE_ETH.toString()) + BigInt(interest.toString());

      await expect(fixedDeposit.connect(user1).withdraw(0))
        .to.emit(fixedDeposit, "Withdrawn")
        .withArgs(user1.address, 0n, ONE_ETH, interest, totalExpected);
    });

    it("should mark deposit as withdrawn after claim", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });
      await time.increase(PERIOD_30);
      await fixedDeposit.connect(user1).withdraw(0);

      const dep = await fixedDeposit.getDeposit(0);
      expect(dep.withdrawn).to.be.true;
    });

    it("should revert on double withdrawal", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });
      await time.increase(PERIOD_30);
      await fixedDeposit.connect(user1).withdraw(0);

      await expect(
        fixedDeposit.connect(user1).withdraw(0)
      ).to.be.revertedWith("FixedDeposit: already withdrawn");
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // TEST 7 — Edge Cases
  // ─────────────────────────────────────────────────────────────────────
  describe("Test 7: Edge Cases", function () {
    it("should handle the exact minimum deposit correctly", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: MIN_DEPOSIT });
      const dep = await fixedDeposit.getDeposit(0);
      expect(dep.principal).to.equal(MIN_DEPOSIT);
    });

    it("should handle a very large deposit", async function () {
      let bigDeposit = ethers.parseEther ? ethers.parseEther("100") : ethers.utils.parseEther("100");
      let fundAmount = ethers.parseEther ? ethers.parseEther("50") : ethers.utils.parseEther("50");
      
      // Top up reserve so there's enough for interest
      await fixedDeposit.connect(owner).fundReserve({ value: fundAmount });
      await fixedDeposit.connect(user1).deposit(PERIOD_180, { value: bigDeposit });
      await time.increase(PERIOD_180);
      await expect(fixedDeposit.connect(user1).withdraw(0)).to.not.be.reverted;
    });

    it("should maintain independent state for concurrent deposits by different users", async function () {
      await fixedDeposit.connect(user1).deposit(PERIOD_30, { value: ONE_ETH });
      await fixedDeposit.connect(user2).deposit(PERIOD_90, { value: ONE_ETH });

      // user1's deposit matures after 30 days
      await time.increase(PERIOD_30);
      await expect(fixedDeposit.connect(user1).withdraw(0)).to.not.be.reverted;

      // user2's deposit is still locked
      await expect(fixedDeposit.connect(user2).withdraw(1))
        .to.be.revertedWith("FixedDeposit: deposit not matured");

      // After 90 days total user2 can withdraw
      await time.increase(PERIOD_90 - PERIOD_30);
      await expect(fixedDeposit.connect(user2).withdraw(1)).to.not.be.reverted;
    });
  });
});
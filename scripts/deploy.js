const { ethers } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();

  console.log("Avalon Labs — FixedDeposit Protocol Deployment");
  console.log(`Network  : ${network.name} (chainId: ${network.chainId})`);
  console.log("PRIVATE_KEY loaded:", !!process.env.PRIVATE_KEY);
  console.log(`Deployer : ${deployer.address}`);
  console.log(`Balance  : ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`);

  // Seed reserve: send 0.5 ETH on local, 0.05 ETH on testnet
  const seedAmount = network.chainId === 31337n
    ? ethers.parseEther("0.5")
    : ethers.parseEther("0.05");

  console.log(`Seeding contract reserve with ${ethers.formatEther(seedAmount)} ETH ...`);

  const FixedDeposit = await ethers.getContractFactory("FixedDeposit");
  const fixedDeposit = await FixedDeposit.deploy({ value: seedAmount });
  await fixedDeposit.waitForDeployment();

  const address = await fixedDeposit.getAddress();

  console.log(`Contract deployed to : ${address}`);
  console.log(`Reserve balance      : ${ethers.formatEther(await fixedDeposit.reserveBalance())} ETH`);

  // Verify key constants
  console.log("Contract parameters:");
  console.log(`  MIN_DEPOSIT   : ${ethers.formatEther(await fixedDeposit.MIN_DEPOSIT())} ETH`);
  console.log(`  APR_30_DAYS   : ${await fixedDeposit.APR_30_DAYS()} bps (5%)`);
  console.log(`  APR_90_DAYS   : ${await fixedDeposit.APR_90_DAYS()} bps (8%)`);
  console.log(`  APR_180_DAYS  : ${await fixedDeposit.APR_180_DAYS()} bps (12%)`);

  if (network.name !== "hardhat" && network.name !== "localhost") {
    console.log("\nVerify on Etherscan:");
    console.log(`  npx hardhat verify --network ${network.name} ${address}`);
  }

  return address;
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

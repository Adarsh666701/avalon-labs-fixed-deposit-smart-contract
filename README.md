# FixedDeposit Protocol — Avalon Labs

A decentralized fixed deposit protocol built with Solidity + Hardhat. Users deposit ETH for a fixed term and earn deterministic interest, receiving principal + interest upon maturity.

---

## Protocol Overview

| Lock Period | APR   | Example (1 ETH) |
|-------------|-------|-----------------|
| 30 days     | 5%    | ~0.00411 ETH    |
| 90 days     | 8%    | ~0.01973 ETH    |
| 180 days    | 12%   | ~0.05918 ETH    |

**Interest Formula:**
```
interest = principal × APR(bps) × lockDuration / (365 days × 10,000)
```

---

## Quick Start

```bash
# Install dependencies
npm install

# Compile contracts
npx hardhat compile

# Run tests (10 test groups, 25+ cases)
npx hardhat test

# Deploy locally
npx hardhat run scripts/deploy.js

# Deploy to Sepolia
PRIVATE_KEY=<your_key> SEPOLIA_RPC_URL=<rpc_url> npx hardhat run scripts/deploy.js --network sepolia
```

---

## Contract: `FixedDeposit.sol`

### Key Functions

| Function | Description |
|----------|-------------|
| `deposit(lockDuration)` | Deposit ETH with a lock period of 30/90/180 days |
| `withdraw(depositId)` | Withdraw principal + interest after maturity |
| `getDeposit(depositId)` | View all details for a deposit |
| `getUserDepositIds(user)` | List all deposit IDs for a user |
| `calculateInterest(principal, aprBps, duration)` | Pure interest calculator |
| `isMatured(depositId)` | Check if a deposit is past maturity |
| `fundReserve()` | Owner-only: top up reserve for interest payments |

### Events

```solidity
event Deposited(address indexed user, uint256 indexed depositId,
                uint256 principal, uint256 lockDuration,
                uint256 aprBps, uint256 maturityTime);

event Withdrawn(address indexed user, uint256 indexed depositId,
                uint256 principal, uint256 interest, uint256 total);

event ReserveFunded(address indexed funder, uint256 amount);
```

---

## Security

- **No early withdrawals** — enforced on-chain with `block.timestamp >= maturityTime`
- **Reentrancy guard** — mutex lock on `deposit` and `withdraw`
- **CEI pattern** — state updated before ETH transfer
- **Access control** — only deposit owner can withdraw; only contract owner can fund reserve
- **Double-spend protection** — `withdrawn` flag prevents re-claiming

---

## Sepolia Deployment

After deploying to Sepolia:
1. Copy the contract address
2. Add Sepolia testnet to MetaMask (chainId: 11155111)
3. Interact via Etherscan or a custom frontend

---

## Project Structure

```
fixed-deposit/
├── contracts/
│   └── FixedDeposit.sol     
├── test/
│   └── FixedDeposit.test.js
├── scripts/
│   └── deploy.js
├── hardhat.config.js
└── README.md
```

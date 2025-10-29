
# Digital Goods & NFT Marketplace — Minimal Full Stack

This is a **working, minimal reference implementation** of the third idea: a platform to display, sell, and buy digital goods (game skins, weapons, avatars, etc.) with optional **NFT minting and on-chain auctions/sales**.

It includes:
- **Smart Contracts (Solidity)** for ERC-721 items and a simple marketplace
- **Backend (Node + Express + SQLite)** for user accounts (merchant/buyer), off-chain product metadata, and fee records
- **Frontend (vanilla HTML + Ethers.js)** to connect a wallet, mint/list/buy

> ⚠️ This is an educational starter. Before production, add rate-limits, CSRF protection, file scanning, role-based authorization, audits, etc.

---

## Quick Start (Local)

### 1) Contracts (Remix)
1. Open https://remix.ethereum.org
2. Create two files in Remix **contracts/**: `GameItem.sol` and `Marketplace.sol` (copy from `smart-contracts/` here).  
3. **Compile** both (Solidity ^0.8.20) using Remix "Solidity Compiler".
4. In **Deploy & Run**, choose **Injected Provider - MetaMask** (testnet like Sepolia), and:
   - Deploy `GameItem`.
   - Deploy `Marketplace(feePercent)` — e.g., `Marketplace(250)` for 2.5% fee. Note the deployed address.
5. In MetaMask, get test ETH from a faucet (Sepolia faucet).

### 2) Backend
```bash
cd backend
cp .env.example .env
# edit .env if needed (JWT secret etc.)
npm install
npm run initdb   # creates SQLite db + tables
npm start
# server runs at http://localhost:4000
```

### 3) Frontend
- Open `frontend/index.html` in VS Code Live Server or any static server.
- Or run a simple local HTTP server from the `frontend` folder:
```bash
# Python 3
python -m http.server 8080
# visit http://localhost:8080
```
- **Configure** the contract addresses:
  1. In `/frontend/config.example.js`, copy to `/frontend/config.js` and fill your deployed addresses.

---

## Flow

- **Register/Login** on backend (buyer or merchant). The backend stores users in SQLite and issues a JWT.
- **Merchants** create off-chain product entries (name/desc/image/3D-model URLs) via `/api/products` (JWT required).
- **On-chain**: Mint NFT with `GameItem.mintItem(tokenURI)`, then `approve` or `setApprovalForAll` to `Marketplace`.  
  List via `Marketplace.listItem(nft, tokenId, priceWei)`; buyers call `buy(listingId)` with value.  
  Platform fee goes to `Marketplace` owner (set on deploy).
- **Frontend**: Connect wallet, fill forms to mint/list/buy, and interact with the backend for the product catalog.

---

## Security & Production Notes
- Never trust client input. Validate everything.
- Store images on IPFS (e.g., Pinata, web3.storage) and put the CID in `tokenURI` JSON.
- Use a proper DB (Postgres), production logging, secrets manager, and formal audits for contracts.

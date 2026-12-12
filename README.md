# OrbitGuard — Soroban Delegated Policy Vault for Autonomous AI Agents

> **Built for Stellar Hacks: Full Orbit** · Non-custodial on-chain guardrails on **Stellar Soroban** so autonomous AI agents can execute bounded XLM/SAC payments without ever holding the treasury owner's master key.

- **Live Web App:** `https://azerinvest.github.io/orbitguard-stellar/`
- **1-Click Live Soroban `#DEMO`:** `https://azerinvest.github.io/orbitguard-stellar/#DEMO`
- **Public Cryptographic Proof Center (`/proof`):** `https://azerinvest.github.io/orbitguard-stellar/#proof`
- **Live Stellar Testnet Contract:** [`CAR2ETEU6YEYTSHOC3YHBLK24EK75U5THOHU2X6RRWHVQYJHQYR7KKIR`](https://stellar.expert/explorer/testnet/contract/CAR2ETEU6YEYTSHOC3YHBLK24EK75U5THOHU2X6RRWHVQYJHQYR7KKIR)
- **Stellar Lab Inspector:** [Open Contract in Stellar Lab](https://lab.stellar.org/r/testnet/contract/CAR2ETEU6YEYTSHOC3YHBLK24EK75U5THOHU2X6RRWHVQYJHQYR7KKIR)

---

## Why OrbitGuard?

Autonomous AI agents (cloud-billing bots, API-credit buyers, DeFi/payment executors) need to pay vendors on Stellar — but handing an LLM agent your treasury master key is a single prompt-injection away from a total drain.

**OrbitGuard** solves this at the **Soroban smart-contract layer** (`contracts/orbit-vault/src/lib.rs`):
1. **Zero Master-Key Exposure:** The treasury owner funds the Soroban vault once (`200 XLM` via Stellar Asset Contract `CDLZ...CYSC`) and delegates a strict on-chain `AgentPolicy` to an agent public key.
2. **Deterministic On-Chain Guardrails:** Every `agent_spend(agent, recipient, amount, memo_hash)` call is enforced inside Soroban WASM:
   - **Per-Transaction Cap** (`VaultError::ExceedsPerTxCap`, `#8`)
   - **Rolling 24-Hour Daily Cap** (`VaultError::ExceedsDailyCap`, `#9`) with automatic 86,400s window reset
   - **Whitelisted Merchant Pinning** (`VaultError::RecipientNotAllowed`, `#6`) — stops prompt-injected address swaps before any SAC transfer
   - **Policy Expiry** (`VaultError::PolicyExpired`, `#5`)
   - **Owner Emergency Kill-Switch** (`emergency_freeze(true)` → `VaultError::VaultFrozen`, `#3`)
   - **SHA-256 Invoice Memo Audit Trail** emitted in Soroban contract events
3. **Zero-Friction Judge Verification (`#DEMO` + `/proof`):** Judges do **not** need to install a wallet or acquire Testnet XLM. The web app reads live state from `https://soroban-testnet.stellar.org` and runs **real Soroban `simulateTransaction`** calls against the deployed Testnet WASM — returning genuine `HostError: Error(Contract, #6/#8/#9)` rejections and approved remaining-allowance footprints in under a second.

---

## Verified Stellar Testnet Proof Ledger

All 6 lifecycle transactions are confirmed on **Stellar Testnet** (`Test SDF Network ; September 2015`) and archived in [`STELLAR_TESTNET_PROOF.json`](./STELLAR_TESTNET_PROOF.json):

- **Contract ID:** `CAR2ETEU6YEYTSHOC3YHBLK24EK75U5THOHU2X6RRWHVQYJHQYR7KKIR`
- **WASM SHA-256 (`7,819` bytes):** `96ac27f9644703a626eecec7dffa8919989d4f3787be8276f167414ecb4b6ffd`

| # | Step | Confirmed Testnet Transaction |
|---|---|---|
| 01 | `wasm_upload` | [`36e2ad4e…5ad370d`](https://stellar.expert/explorer/testnet/tx/36e2ad4e5f42f5ed07e331532f2a65d0c6df2223a5c9d6fca2f74330f5ad370d) |
| 02 | `contract_deploy` | [`555fcd36…9febbd4`](https://stellar.expert/explorer/testnet/tx/555fcd360d05f0906c1c45ccc166a596b534a9fe77e3eb6d56235072a9febbd4) |
| 03 | `init_vault` | [`cee6c9c2…72ecf87`](https://stellar.expert/explorer/testnet/tx/cee6c9c2b9d3ae030379b57b93ff547e39b06490c78d0083efae2fa8772ecf87) |
| 04 | `fund_vault_200_xlm` | [`16562471…756887b`](https://stellar.expert/explorer/testnet/tx/1656247123152544397ee2c16339b2f3eba865085b48e184a1ea836a8756887b) |
| 05 | `set_agent_policy_15tx_25day` | [`f0607d6c…a5e837d`](https://stellar.expert/explorer/testnet/tx/f0607d6c4339e65478d869aa16cff170dd72dd525b152c0c579e661a5a5e837d) |
| 06 | `live_agent_spend_15_xlm` | [`8ab6c9bd…0a506f6`](https://stellar.expert/explorer/testnet/tx/8ab6c9bd0f9311cea0bb3e87c0f827aace7ebc45e53e4bb660750c1a20a506f6) |

**Verified On-Chain Rejections:**
- `ExceedsDailyCap` (`12 XLM` attempted when `10 XLM` remained of `25 XLM` daily cap) → `HostError: Error(Contract, #9)`
- `RecipientNotAllowed` (rogue address `GCSF4...LJDT` outside whitelisted merchant `GDLOS...IL2G`) → `HostError: Error(Contract, #6)`

---

## Architecture & Repository Layout

```text
orbitguard-stellar/
├── contracts/orbit-vault/       # Soroban Rust smart contract (5/5 unit tests)
│   └── src/lib.rs               # OrbitVaultContract: init, set_agent_policy, emergency_freeze, agent_spend
├── web/                         # React 19 + Vite + TypeScript + Tailwind v4 + @stellar/stellar-sdk
│   └── src/
│       ├── lib/stellar.ts       # Live Soroban RPC reader & real simulateTransaction engine
│       ├── components/          # VaultDashboard, ProofCenter (/proof), TopNav, JsonViewer
│       └── data/proof.ts        # Verified Testnet TX hashes, error map, Real-vs-Simulated matrix
├── design/stitch/               # Google Stitch MCP ("Orbital Telemetry") design system & screens
├── STELLAR_TESTNET_PROOF.json   # Machine-readable cryptographic deployment proof
└── .github/workflows/           # Automated GitHub Pages deployment
```

---

## Run & Verify Locally

### 1. Soroban Contract Unit Tests (5/5)
```bash
cargo test
```

### 2. Web App + Live Testnet Proof Center
```bash
cd web
npm install
npm run dev
```
Open `http://localhost:5173/#DEMO` for the 1-click live Soroban policy simulation, or `http://localhost:5173/#proof` for the Proof Center.

---

## Honest Real-vs-Simulated Disclosure

| Layer | Mode | Details |
|---|---|---|
| `OrbitVaultContract` WASM | **LIVE ON-CHAIN** | Deployed on Stellar Testnet at `CAR2E...KKIR` (`7,819 bytes`, `5/5` Rust tests). |
| Vault Balance, Config & Policy | **LIVE RPC READ** | Queried directly from `https://soroban-testnet.stellar.org` on page load. |
| Agent Spend Guardrail Simulator (`#DEMO`) | **LIVE SOROBAN SIMULATION** | Runs real `agent_spend()` simulations against the deployed Testnet WASM via Soroban RPC (zero wallet required). |
| Emergency Freeze Preview / Freighter | **WALLET / PREVIEW** | Connect Freighter on Testnet for wallet identity; without owner key, the kill-switch toggle previews `VaultError::VaultFrozen (#3)` transparently. |

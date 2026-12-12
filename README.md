# OrbitGuard v2 — Soroban Delegated Policy Vault for Autonomous AI Agents

> **Built for Stellar Hacks: Full Orbit** · Non-custodial on-chain guardrails on **Stellar Soroban** so autonomous AI agents can execute bounded XLM/SAC payments without ever holding the treasury owner's master key.

- **Live Web App:** `https://azerinvest.github.io/orbitguard-stellar/`
- **1-Click Live Soroban `#DEMO` (Time-Invariant):** `https://azerinvest.github.io/orbitguard-stellar/#DEMO`
- **Public Cryptographic Proof Center (`/proof`):** `https://azerinvest.github.io/orbitguard-stellar/#proof`
- **Live Stellar Testnet Contract (v2):** [`CDNBSP2SAVIV62RADXAPBAKTI7UYMBRNCLC2FG54ODHJNQ3EIZELYPOH`](https://stellar.expert/explorer/testnet/contract/CDNBSP2SAVIV62RADXAPBAKTI7UYMBRNCLC2FG54ODHJNQ3EIZELYPOH)
- **Stellar Lab Inspector:** [Open v2 Contract in Stellar Lab](https://lab.stellar.org/r/testnet/contract/CDNBSP2SAVIV62RADXAPBAKTI7UYMBRNCLC2FG54ODHJNQ3EIZELYPOH)

---

## Why OrbitGuard?

Autonomous AI agents (cloud-billing bots, API-credit buyers, DeFi/payment executors) need to pay vendors on Stellar — but handing an LLM agent your treasury master key is a single prompt-injection away from a total drain.

**OrbitGuard v2** enforces policy boundaries directly inside **Soroban WASM** (`contracts/orbit-vault/src/lib.rs`, `8,901 bytes`, `11/11` Rust unit tests including negative auth tests):

```mermaid
flowchart LR
    Owner["Treasury Owner Key"] -->|"init / set_agent_policy / emergency_freeze / withdraw"| Vault["OrbitVaultContract v2 (Soroban WASM)"]
    Agent["Autonomous AI Agent Key (No Owner Key)"] -->|"agent_spend(recipient, amount, sha256_memo)"| Vault
    Vault -->|"Checks: !frozen, allowlist, per_tx_cap, 24h daily_cap, expiry"| Gate{"Soroban Guardrail Gate"}
    Gate -->|"PASS (CEI + TTL bump)"| Merchant["Whitelisted Stellar Merchant (SAC XLM Transfer)"]
    Gate -->|"FAIL (#3/#5/#6/#7/#8/#9)"| Blocked["Deterministic HostError Revert"]
```

### Security & Soroban Engineering (v2)
- **Zero Master-Key Exposure:** Treasury owner funds the Soroban vault (`200 XLM` via Native XLM SAC `CDLZ...CYSC`) and delegates scoped authority to an agent key.
- **Deterministic On-Chain Guardrails:**
  - **Multi-Merchant Allowlist** (`Vec<Address>` → `VaultError::RecipientNotAllowed`, `#6`; `EmptyAllowlist`, `#10`)
  - **Per-Transaction Cap** (`VaultError::ExceedsPerTxCap`, `#8`)
  - **Rolling 24-Hour Daily Cap** (`VaultError::ExceedsDailyCap`, `#9`) with automatic 86,400s window reset
  - **Policy Expiry & Revocation** (`VaultError::PolicyExpired`, `#5`; `revoke_agent_policy()` → `PolicyNotFound`, `#4`)
  - **Owner Kill-Switch & Non-Custodial Recovery** (`emergency_freeze(true)` → `#3`; `withdraw(to, amount)` works even while frozen so funds are never locked)
- **Soroban Production Hygiene:**
  - **Storage TTL Management:** Every write calls `extend_ttl()` on both `instance()` and `persistent()` storage (~30-day bump).
  - **Checks-Effects-Interactions (CEI) & Checked Math:** All state updates & `checked_add` arithmetic commit before `token_client.transfer()`.
  - **Negative Auth Test Coverage:** Unit tests explicitly verify unauthorized callers panic with `HostError: Error(Auth, InvalidAction)` when `mock_all_auths` is cleared.

---

## Verified Stellar Testnet Proof Ledger (v2)

All 7 lifecycle transactions are confirmed on **Stellar Testnet** (`Test SDF Network ; September 2015`) and archived in [`STELLAR_TESTNET_PROOF.json`](./STELLAR_TESTNET_PROOF.json):

- **Contract ID (v2):** `CDNBSP2SAVIV62RADXAPBAKTI7UYMBRNCLC2FG54ODHJNQ3EIZELYPOH`
- **WASM SHA-256 (`8,901` bytes):** `990f93609d270420d543532f566d98aeb8d034b920ef7557c18607e37c7bde8e`

| # | Step | Confirmed Testnet Transaction |
|---|---|---|
| 01 | `wasm_upload` | [`0e0fd069…cf5912f1`](https://stellar.expert/explorer/testnet/tx/0e0fd069aed35cfbe8117f9372f225f6c8b6ecb646024cd814c3688dcf5912f1) |
| 02 | `contract_deploy` | [`5ad1c4fa…3762a78d`](https://stellar.expert/explorer/testnet/tx/5ad1c4fa1400f437e624e07dd6c364664cf1c3dd6ca5ac3a797321c23762a78d) |
| 03 | `init_vault` | [`2af7f9b4…626c1a5f`](https://stellar.expert/explorer/testnet/tx/2af7f9b409624717b38b8c30885d839f3a0f7e647bf89556d8b516d6626c1a5f) |
| 04 | `fund_vault_200_xlm` | [`04f55d74…df4061518`](https://stellar.expert/explorer/testnet/tx/04f55d746acf7e54acdf95555d035f9d489a2259c1cdd335866c453df4061518) |
| 05 | `set_agent_policy_15tx_25day` | [`f6218acf…3927a5cd`](https://stellar.expert/explorer/testnet/tx/f6218acf720c267c9ca031d6155a7b2f94cc03a5ea598c18037ffa2c3927a5cd) |
| 06 | `live_agent_spend_15_xlm` | [`8bd1c3b3…4ec46a8ad`](https://stellar.expert/explorer/testnet/tx/8bd1c3b3c054ad6f7605f973c5bf05f6888f49a1883c9661d801ba54ec46a8ad) |
| 07 | `owner_withdraw_5_xlm` | [`016ef0c8…d9e307cc`](https://stellar.expert/explorer/testnet/tx/016ef0c89a5cbe2763203c0a77ae7700af7118245410f43b0096f861d9e307cc) |

**Verified On-Chain Rejections:**
- `RecipientNotAllowed` (rogue address `GCSF4...LJDT` — **time-invariant**) → `HostError: Error(Contract, #6)`
- `ExceedsPerTxCap` (`18 XLM > 15 XLM` cap — **time-invariant**) → `HostError: Error(Contract, #8)`
- `ExceedsDailyCap` (`12 XLM` when `10 XLM` left in 24h window) → `HostError: Error(Contract, #9)`

---

## Run & Verify Locally

### 1. Soroban Contract Unit Tests (`11/11` Passing)
```bash
cargo test
```

### 2. Runnable AI Billing Agent Tool-Call Script (Zero Keys Required)
```bash
cd web && npm install
node ../examples/billing-agent.mjs
```
Executes 3 real Soroban RPC simulations against Testnet v2 (`8 XLM` approved, `#6` prompt-injection blocked, `#8` per-tx cap blocked).

### 3. Web App + Live Testnet Proof Center
```bash
cd web
npm run dev
```
Open `http://localhost:5173/#DEMO` for the time-invariant 1-click live Soroban attack simulation, or `http://localhost:5173/#proof` for the Proof Center.

---

## Honest Real-vs-Simulated Disclosure

| Layer | Mode | Details |
|---|---|---|
| `OrbitVaultContract` v2 WASM | **LIVE ON-CHAIN** | Deployed on Stellar Testnet at `CDNBS...YPOH` (`8,901 bytes`, `11/11` Rust tests, `7` confirmed TXs). |
| Vault Balance, Config, Policy & Events | **LIVE RPC READ** | Queried directly from `https://soroban-testnet.stellar.org` via `simulateTransaction` + `getEvents`. |
| Agent Spend Guardrail Simulator (`#DEMO`) | **LIVE SOROBAN SIMULATION** | Runs real `agent_spend()` simulations against deployed Testnet WASM v2 via Soroban RPC (zero wallet required). |
| Freighter Identity & Kill-Switch Preview | **WALLET / PREVIEW** | Connect Freighter to inspect your Testnet address; the Emergency Freeze toggle runs a clearly labeled client-side preview of `VaultError::VaultFrozen (#3)` when you do not hold the vault owner key. |

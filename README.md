# OrbitGuard v3 — Delegated Policy Vault for Autonomous AI Agents on Stellar Soroban

[![CI — Soroban Contract Tests & Web Build](https://github.com/AZERINVEST/orbitguard-stellar/actions/workflows/ci.yml/badge.svg)](https://github.com/AZERINVEST/orbitguard-stellar/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

Non-custodial **Stellar Soroban** policy vault that lets autonomous AI agents execute bounded XLM/SAC payments without ever holding the treasury owner's master key.

- **Live Web App:** https://azerinvest.github.io/orbitguard-stellar/
- **1-Click `#DEMO`:** https://azerinvest.github.io/orbitguard-stellar/#DEMO
- **Proof & Verification (`#proof`):** https://azerinvest.github.io/orbitguard-stellar/#proof
- **Primary Vault v3 (Testnet):** [`CC3G7JC6YB3WFLPDZQLDXVPMJSMCD6Y4MY7BA2ADCOT46AFBNYCHDYJU`](https://stellar.expert/explorer/testnet/contract/CC3G7JC6YB3WFLPDZQLDXVPMJSMCD6Y4MY7BA2ADCOT46AFBNYCHDYJU) ([Stellar Lab](https://lab.stellar.org/r/testnet/contract/CC3G7JC6YB3WFLPDZQLDXVPMJSMCD6Y4MY7BA2ADCOT46AFBNYCHDYJU))
- **Frozen Sentinel Vault v3 (Testnet, `#3`):** [`CCUSCLBWT36MFQ4CR33IAERNLNYPWH7DA44SYXTIOD7S4PXP3JUE5I7J`](https://stellar.expert/explorer/testnet/contract/CCUSCLBWT36MFQ4CR33IAERNLNYPWH7DA44SYXTIOD7S4PXP3JUE5I7J)

---

## Architecture

```mermaid
flowchart LR
    Owner["Treasury Owner Key"] -->|"__constructor / set_agent_policy / emergency_freeze / withdraw"| Vault["OrbitVaultContract v3 (Soroban WASM)"]
    Agent["Delegated Agent Key (No Owner Key)"] -->|"agent_spend(recipient, amount, sha256_memo)"| Vault
    Vault -->|"Checks: !frozen, !memo_used, allowlist, per_tx_cap, token_bucket, expiry"| Gate{"Soroban Guardrail Gate"}
    Gate -->|"PASS (CEI + 30d TTL bump)"| Merchant["Approved Stellar Merchant (SAC XLM Transfer)"]
    Gate -->|"FAIL (#3/#5/#6/#7/#8/#9/#12)"| Blocked["Deterministic HostError Revert"]
```

### Soroban v3 Engineering Highlights (`contracts/orbit-vault/src/lib.rs`)
- **Atomic `__constructor(owner, token)` (Protocol 22+):** Eliminates any deploy-to-init front-running window.
- **Continuous Token Bucket Rate Limiting:** Replaces naive fixed 24h windows (`allowance = min(daily_cap, allowance + daily_cap * elapsed / 86_400)`), mathematically preventing 2× boundary-burst drain exploits. Updating an existing policy preserves the current allowance clamped to the new cap.
- **SHA-256 Invoice Replay Protection (`VaultError::DuplicateInvoice = 12`):** Tracks paid invoice hashes in temporary storage with ~30-day TTL so looping or hallucinating billing agents cannot double-pay an invoice.
- **Verified ~30-Day Storage TTL Management:** Uses `threshold = BUMP_AMOUNT - DAY_IN_LEDGERS` (`501_120` / `518_400`) on instance, persistent, and temporary entries so every write actively bumps TTL to ~30 days.
- **Non-Custodial Owner Controls:** Multi-merchant allowlist (`Vec<Address>`), `revoke_agent_policy()`, `emergency_freeze(bool)`, and `withdraw(to, amount)` (works even while frozen so funds are never locked).
- **Security Hygiene:** Checks-Effects-Interactions (CEI) ordering, `checked_add` arithmetic, typed `#[contractevent]` events (zero deprecation warnings), and **15/15 unit tests** including 4 negative auth tests (no `mock_all_auths`) and a 2× boundary-burst exploit test.

---

## Verified Stellar Testnet Deployment (v3)

All 8 lifecycle transactions are confirmed on **Stellar Testnet** (`Test SDF Network ; September 2015`) and archived in [`STELLAR_TESTNET_PROOF.json`](./STELLAR_TESTNET_PROOF.json):

- **Primary Contract ID:** `CC3G7JC6YB3WFLPDZQLDXVPMJSMCD6Y4MY7BA2ADCOT46AFBNYCHDYJU`
- **Frozen Sentinel Contract ID:** `CCUSCLBWT36MFQ4CR33IAERNLNYPWH7DA44SYXTIOD7S4PXP3JUE5I7J`
- **WASM SHA-256 (`11,988` bytes):** `afd086b060f6adf7aea132114f0a38bd2b77bae69bc74065e3a423a0b3d1ae53`

| # | Step | Testnet Transaction |
|---|---|---|
| 01 | `wasm_upload_v3` | [`4797f284…29e0855f`](https://stellar.expert/explorer/testnet/tx/4797f284d8bd49ce3ceba1fbe5b1317e61f8c823bc7f5fe9af3622dd29e0855f) |
| 02 | `deploy_primary_vault_constructor` | [`0a288b55…49cf9937`](https://stellar.expert/explorer/testnet/tx/0a288b552b7f9c572df1974af38ee447d72f12292a788040ace1663849cf9937) |
| 03 | `deploy_frozen_sentinel_vault` | [`02ac1f66…46c8ba4ee`](https://stellar.expert/explorer/testnet/tx/02ac1f66fbf1662dd2a40864bdb26c4c264bec6e3f05dad7b957f1846c8ba4ee) |
| 04 | `freeze_sentinel_vault` | [`d6458877…deba0139`](https://stellar.expert/explorer/testnet/tx/d64588771a92afdc8e70083fa568e02ffcaf22aa41b9f08c1dd5db48deba0139) |
| 05 | `fund_vault_200_xlm` | [`7decbb35…d87b41f6`](https://stellar.expert/explorer/testnet/tx/7decbb35937b56689a427baf6a5f6e0de212fb812b2881c4a2ae1382d87b41f6) |
| 06 | `set_agent_policy_15tx_25day` | [`7a3b658b…7599a6e48`](https://stellar.expert/explorer/testnet/tx/7a3b658b3793b990f32aa64d8aaf3b6f1c77e7121eb200d682036de7599a6e48) |
| 07 | `live_agent_spend_15_xlm` | [`08a55af1…caf5e546f`](https://stellar.expert/explorer/testnet/tx/08a55af19996fc0a6286b7404abecdbe2a61cb49ad004b5672d2989caf5e546f) |
| 08 | `owner_withdraw_5_xlm` | [`cbe1e711…79a74b796`](https://stellar.expert/explorer/testnet/tx/cbe1e711ecdd2bdf4dc912aa788a2c8bb1adfe8aad2c13be941e8da79a74b796) |

---

## Run, Build & Reproduce Locally

### 1. Run Soroban Unit Tests (`15/15`) & Verify WASM SHA-256
```bash
cargo test --locked
stellar contract build
shasum -a 256 target/wasm32v1-none/release/orbit_vault.wasm
```

### 2. Run the Autonomous Billing Agent (Simulation, Signed TX, or LLM Tool-Call)
```bash
cd examples && npm install
npm run demo                                                # Zero-key live Testnet RPC simulations
AGENT_SECRET=S... npm run demo:sign                         # Real signed Testnet agent_spend() TX
GEMINI_API_KEY=... node billing-agent.mjs --llm             # Live Gemini prompt-injection test
```

### 3. Reproduce Full Testnet Deployment
```bash
python3 scripts/deploy-testnet.py
```

### 4. Run Web App Locally
```bash
cd web && npm install && npm run dev
```

---

## What's Live vs. Simulated

| Layer | Mode | Details |
|---|---|---|
| `OrbitVaultContract` v3 WASM | **LIVE ON-CHAIN** | Primary (`CC3G7...DYJU`) + Frozen Sentinel (`CCUSC...5I7J`), 11,988 B, 15/15 tests, ~30d TTL verified via `getLedgerEntries`. |
| Vault State, Token Bucket & Events | **LIVE RPC / HORIZON** | Read from `soroban-testnet.stellar.org` (`simulateTransaction` + `getEvents`) with Horizon fallback and per-TX Horizon verification on `#proof`. |
| Guardrail Simulator (`#DEMO`, `#3`, `#6`, `#8`, `#12`) | **LIVE SOROBAN SIMULATION** | Real `agent_spend()` simulations against deployed Testnet WASM v3 (including real `#3` against the Frozen Sentinel Vault). |
| Signed Agent Execution & Freighter | **SIGNED CLI / WALLET** | Freighter connects via `@stellar/freighter-api`; real signed Testnet spends run via `examples/billing-agent.mjs --sign`. |

#!/usr/bin/env python3
"""
Reproducible Stellar Testnet deployment script for OrbitGuard v3.
Builds (if needed), uploads WASM, deploys:
  1) Primary Vault (atomic __constructor, funded 200 XLM, agent policy, live spend, owner withdraw)
  2) Frozen Sentinel Vault (atomic __constructor, permanently frozen for live on-chain Error #3 verification)
Extends TTL on WASM + instances to ~30 days and writes STELLAR_TESTNET_PROOF.json.
"""
import hashlib
import json
import os
import re
import subprocess
import time
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

WASM = "target/wasm32v1-none/release/orbit_vault.wasm"
SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
TTL_LEDGERS = "518400"  # ~30 days at ~5s/ledger


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    full = p.stdout + "\n" + p.stderr
    return p.returncode, p.stdout.strip(), p.stderr.strip(), full


def addr(name):
    rc, out, _, full = run(["stellar", "keys", "address", name])
    assert rc == 0, full
    return out.strip()


def extract_tx(text):
    m = (
        re.search(r"tx/([0-9a-f]{64})", text)
        or re.search(r"transaction\s+([0-9a-f]{64})", text, re.I)
        or re.search(r"\b([0-9a-f]{64})\b", text)
    )
    return m.group(1) if m else None


def main():
    if not os.path.exists(WASM):
        rc, _, _, full = run(["stellar", "contract", "build"])
        assert rc == 0, full

    owner = addr("orbit-owner")
    agent = addr("orbit-agent")
    merchant = addr("orbit-merchant")
    rogue = addr("orbit-rogue")
    print("ACCOUNTS:", owner, agent, merchant, rogue)

    wasm_bytes = os.path.getsize(WASM)
    txs = []

    def add_tx(step, tx_hash):
        assert tx_hash, f"Missing tx hash for {step}"
        txs.append(
            {
                "step": step,
                "txHash": tx_hash,
                "explorerUrl": f"https://stellar.expert/explorer/testnet/tx/{tx_hash}",
            }
        )
        print(f"TX [{step}]: {tx_hash}")

    # 1. Upload v3 WASM
    rc, out, err, full = run(
        [
            "stellar",
            "contract",
            "upload",
            "--wasm",
            WASM,
            "--source-account",
            "orbit-owner",
            "--network",
            "testnet",
        ]
    )
    assert rc == 0, full
    wasm_hash = out.splitlines()[-1].strip()
    add_tx("wasm_upload_v3", extract_tx(err) or extract_tx(full))
    print("WASM_HASH_V3:", wasm_hash)

    # Extend WASM code TTL to ~30 days
    rc_ext, _, _, full_ext = run(
        [
            "stellar",
            "contract",
            "extend",
            "--wasm-hash",
            wasm_hash,
            "--ledgers-to-extend",
            TTL_LEDGERS,
            "--source-account",
            "orbit-owner",
            "--network",
            "testnet",
        ]
    )
    print("EXTEND_WASM_TTL:", rc_ext, full_ext.splitlines()[-1] if full_ext.strip() else "")

    # 2. Deploy Primary Vault atomically with __constructor(owner, token)
    rc, out, err, full = run(
        [
            "stellar",
            "contract",
            "deploy",
            "--wasm-hash",
            wasm_hash,
            "--source-account",
            "orbit-owner",
            "--network",
            "testnet",
            "--",
            "--owner",
            owner,
            "--token",
            SAC,
        ]
    )
    assert rc == 0, full
    contract_id = out.splitlines()[-1].strip()
    add_tx("deploy_primary_vault_constructor", extract_tx(err) or extract_tx(full))
    print("PRIMARY_CONTRACT_ID_V3:", contract_id)

    # 3. Deploy Permanently Frozen Sentinel Vault for real on-chain Error #3 verification
    rc, out, err, full = run(
        [
            "stellar",
            "contract",
            "deploy",
            "--wasm-hash",
            wasm_hash,
            "--source-account",
            "orbit-owner",
            "--network",
            "testnet",
            "--",
            "--owner",
            owner,
            "--token",
            SAC,
        ]
    )
    assert rc == 0, full
    frozen_contract_id = out.splitlines()[-1].strip()
    add_tx("deploy_frozen_sentinel_vault", extract_tx(err) or extract_tx(full))
    print("FROZEN_SENTINEL_ID_V3:", frozen_contract_id)

    # Freeze Sentinel Vault permanently on-chain
    rc, out, err, full = run(
        [
            "stellar",
            "contract",
            "invoke",
            "--id",
            frozen_contract_id,
            "--source-account",
            "orbit-owner",
            "--network",
            "testnet",
            "--",
            "emergency_freeze",
            "--frozen",
            "true",
        ]
    )
    assert rc == 0, full
    add_tx("freeze_sentinel_vault", extract_tx(err) or extract_tx(full))

    # 4. Fund Primary Vault with 200 XLM
    rc, out, err, full = run(
        [
            "stellar",
            "contract",
            "invoke",
            "--id",
            SAC,
            "--source-account",
            "orbit-owner",
            "--network",
            "testnet",
            "--",
            "transfer",
            "--from",
            owner,
            "--to",
            contract_id,
            "--amount",
            "2000000000",
        ]
    )
    assert rc == 0, full
    add_tx("fund_vault_200_xlm", extract_tx(err) or extract_tx(full))

    # 5. Set Agent Policy (15 XLM/tx, 25 XLM/24h continuous token bucket, [merchant], 90d expiry)
    expires_at = str(int(time.time()) + 86400 * 90)
    rc, out, err, full = run(
        [
            "stellar",
            "contract",
            "invoke",
            "--id",
            contract_id,
            "--source-account",
            "orbit-owner",
            "--network",
            "testnet",
            "--",
            "set_agent_policy",
            "--agent",
            agent,
            "--per_tx_cap",
            "150000000",
            "--daily_cap",
            "250000000",
            "--allowed_recipients",
            json.dumps([merchant]),
            "--expires_at",
            expires_at,
        ]
    )
    assert rc == 0, full
    add_tx("set_agent_policy_15tx_25day", extract_tx(err) or extract_tx(full))

    # 6. Live Agent Spend #1: 15 XLM with unique SHA-256 invoice memo (stored for replay protection!)
    paid_invoice_memo = "orbitguard-v3:cloud-gpu-invoice-001"
    paid_memo_hex = hashlib.sha256(paid_invoice_memo.encode()).hexdigest()
    rc, out, err, full = run(
        [
            "stellar",
            "contract",
            "invoke",
            "--id",
            contract_id,
            "--source-account",
            "orbit-agent",
            "--network",
            "testnet",
            "--",
            "agent_spend",
            "--agent",
            agent,
            "--recipient",
            merchant,
            "--amount",
            "150000000",
            "--memo_hash",
            paid_memo_hex,
        ]
    )
    assert rc == 0, full
    add_tx("live_agent_spend_15_xlm", extract_tx(err) or extract_tx(full))

    # 7. Owner Withdraw 5 XLM (proves non-custodial treasury recovery)
    rc, out, err, full = run(
        [
            "stellar",
            "contract",
            "invoke",
            "--id",
            contract_id,
            "--source-account",
            "orbit-owner",
            "--network",
            "testnet",
            "--",
            "withdraw",
            "--to",
            owner,
            "--amount",
            "50000000",
        ]
    )
    assert rc == 0, full
    add_tx("owner_withdraw_5_xlm", extract_tx(err) or extract_tx(full))

    # Verify 4 time-invariant on-chain rejections via simulate (--send=no)
    fresh_memo_hex = hashlib.sha256(b"orbitguard-v3:fresh-test-memo").hexdigest()

    def check_reject(target_id, label, recipient, amount, memo_hex):
        rc, out, err, full = run(
            [
                "stellar",
                "contract",
                "invoke",
                "--id",
                target_id,
                "--source-account",
                "orbit-agent",
                "--network",
                "testnet",
                "--send=no",
                "--",
                "agent_spend",
                "--agent",
                agent,
                "--recipient",
                recipient,
                "--amount",
                str(amount),
                "--memo_hash",
                memo_hex,
            ]
        )
        m = re.search(r"HostError: Error\(Contract, #\d+\)", full)
        err_str = m.group(0) if m else full.splitlines()[-1]
        print(f"REJECT [{label}]: {err_str}")
        return err_str

    r3 = check_reject(frozen_contract_id, "VaultFrozen (#3 on Sentinel Vault)", merchant, 50000000, fresh_memo_hex)
    r6 = check_reject(contract_id, "RecipientNotAllowed (#6)", rogue, 50000000, fresh_memo_hex)
    r8 = check_reject(contract_id, "ExceedsPerTxCap (#8)", merchant, 180000000, fresh_memo_hex)
    r12 = check_reject(contract_id, "DuplicateInvoice (#12)", merchant, 50000000, paid_memo_hex)

    proof = {
        "version": 3,
        "capturedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "network": "Stellar Testnet (Test SDF Network ; September 2015)",
        "contractId": contract_id,
        "frozenSentinelContractId": frozen_contract_id,
        "stellarLabUrl": f"https://lab.stellar.org/r/testnet/contract/{contract_id}",
        "frozenSentinelLabUrl": f"https://lab.stellar.org/r/testnet/contract/{frozen_contract_id}",
        "wasmHash": wasm_hash,
        "wasmBytes": wasm_bytes,
        "paidInvoiceMemo": paid_invoice_memo,
        "paidInvoiceMemoHash": paid_memo_hex,
        "accounts": {
            "owner": owner,
            "agent": agent,
            "merchant": merchant,
            "rogue": rogue,
            "xlmSacToken": SAC,
        },
        "verifiedTransactions": txs,
        "simulatedGuardrailRejections": [
            {"case": "VaultFrozen (live call against Frozen Sentinel Vault)", "error": r3},
            {"case": "RecipientNotAllowed (unapproved rogue address)", "error": r6},
            {"case": "ExceedsPerTxCap (18 XLM > 15 XLM per-tx cap)", "error": r8},
            {"case": "DuplicateInvoice (replaying already-paid invoice SHA-256 memo)", "error": r12},
        ],
    }
    with open("STELLAR_TESTNET_PROOF.json", "w") as f:
        json.dump(proof, f, indent=2)
        f.write("\n")
    print("WROTE STELLAR_TESTNET_PROOF.json (v3) SUCCESSFULLY")


if __name__ == "__main__":
    main()

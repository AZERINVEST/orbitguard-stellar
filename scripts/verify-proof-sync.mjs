#!/usr/bin/env node
/**
 * CI Proof Integrity Check:
 * Verifies STELLAR_TESTNET_PROOF.json and web/src/data/proof.ts stay 100% synchronized
 * and that paidInvoiceMemoHash === SHA-256(paidInvoiceMemo).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const proofJson = JSON.parse(fs.readFileSync(path.join(root, 'STELLAR_TESTNET_PROOF.json'), 'utf8'));
const proofTs = fs.readFileSync(path.join(root, 'web/src/data/proof.ts'), 'utf8');

const expectedMemoHash = crypto
  .createHash('sha256')
  .update(proofJson.paidInvoiceMemo)
  .digest('hex');

if (proofJson.paidInvoiceMemoHash !== expectedMemoHash) {
  throw new Error(
    `STELLAR_TESTNET_PROOF.json memo hash mismatch: got ${proofJson.paidInvoiceMemoHash}, expected ${expectedMemoHash}`
  );
}

for (const field of [
  'contractId',
  'frozenSentinelContractId',
  'wasmHash',
  'paidInvoiceMemo',
  'paidInvoiceMemoHash',
]) {
  const val = proofJson[field];
  if (!proofTs.includes(val)) {
    throw new Error(`web/src/data/proof.ts is missing ${field}=${val} from STELLAR_TESTNET_PROOF.json`);
  }
}

for (const tx of proofJson.verifiedTransactions) {
  if (!proofTs.includes(tx.txHash)) {
    throw new Error(`web/src/data/proof.ts is missing txHash ${tx.txHash} (${tx.step})`);
  }
}

console.log(
  `OK: Proof sync verified (${proofJson.verifiedTransactions.length} TXs, contract ${proofJson.contractId}, memo SHA-256 ${expectedMemoHash})`
);

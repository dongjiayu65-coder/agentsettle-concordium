// SpendGuard — buyer-side spend policy, ported from the HashKey AgentSettle
// build (same logic, Concordium identifiers): per-payment cap, per-payer
// daily cap, payTo allowlist. Violations are classified POLICY: the payment
// must not be attempted at all.
// Amounts are in the settlement asset's smallest units (EUDemo: 6 decimals).
import { CONFIG } from './config.mjs';

const allowlistEnv = (process.env.SPENDGUARD_ALLOWLIST || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export const SPENDGUARD = {
  perPaymentCap: 5_000_000n, // 5 EUDemo
  dailyCap: 20_000_000n, // 20 EUDemo per payer per UTC day
  payToAllowlist: new Set(allowlistEnv.length ? allowlistEnv : [CONFIG.sellerAddress]),
};

const dailyTotals = new Map(); // `${payer}:${utcDay}` -> BigInt committed total

function utcDay(nowSec) {
  return new Date(Number(nowSec) * 1000).toISOString().slice(0, 10);
}

// Pure check; on success returns the daily-ledger key to record against.
// `req` is an x402 paymentRequirements entry: { payTo, maxAmountRequired, asset, network }
export function checkSpendGuard(payer, req, nowSec = BigInt(Math.floor(Date.now() / 1000))) {
  if (!SPENDGUARD.payToAllowlist.has(req.payTo)) {
    return { ok: false, outcomeClass: 'POLICY', reason: `payTo ${req.payTo} is not in the allowlist` };
  }
  if (req.asset !== CONFIG.asset) {
    return { ok: false, outcomeClass: 'POLICY', reason: `asset ${req.asset} is not the settlement asset ${CONFIG.asset}` };
  }
  const amount = BigInt(req.maxAmountRequired);
  if (amount > SPENDGUARD.perPaymentCap) {
    return { ok: false, outcomeClass: 'POLICY', reason: `amount ${amount} exceeds per-payment cap ${SPENDGUARD.perPaymentCap}` };
  }
  const key = `${payer}:${utcDay(nowSec)}`;
  const spent = dailyTotals.get(key) || 0n;
  if (spent + amount > SPENDGUARD.dailyCap) {
    return { ok: false, outcomeClass: 'POLICY', reason: `daily cap exceeded: committed ${spent} + ${amount} > ${SPENDGUARD.dailyCap}` };
  }
  return { ok: true, key };
}

export function recordSpend(key, amount) {
  dailyTotals.set(key, (dailyTotals.get(key) || 0n) + amount);
}

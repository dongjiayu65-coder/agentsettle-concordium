// Verifier — independent decision on a settled payment, ported from the
// HashKey build: delivery happens only on ACCEPT. Two legs, both must pass:
//   1. payment leg — the facilitator's verify/settle results and the
//      on-chain settlement transaction;
//   2. identity leg — the counterparty's CIS-8004 badge, resolved trustlessly
//      against the testnet Agent Registry <12802, 0> (app/registry.mjs):
//      registered, status Active, and the Agent Card served at agent_uri
//      hashes to the on-chain metadata_hash.
// A failed badge check classifies the payment POLICY: the counterparty is
// not a verified agent, so the trade must not happen at all.
import { checkBadge as registryCheckBadge } from './registry.mjs';

// accountAddress: the counterparty account (buyer checks the seller's
// payTo; the seller checks the payer). Returns the registry verdict.
export async function checkBadge(accountAddress) {
  return registryCheckBadge(accountAddress);
}

// settleResult: { status, json } from facilitator.settle()
// verifyResult: { status, json } from facilitator.verify()
// badgeResult:  result of checkBadge() for the counterparty (optional;
//               when provided, ACCEPT requires badgeResult.ok)
export function verifySettlement({ requirements, verifyResult, settleResult, badgeResult = null }) {
  const trace = [];
  if (badgeResult) {
    for (const line of badgeResult.trace || []) trace.push(`badge: ${line}`);
    if (!badgeResult.ok) {
      trace.push(`badge check failed: ${badgeResult.reason}`);
      return { ok: false, outcomeClass: 'POLICY', trace };
    }
    trace.push(`badge: valid (token ${badgeResult.tokenId}, ${badgeResult.badge})`);
  }
  if (verifyResult.json?.isValid !== true) {
    trace.push(`facilitator verify did not pass: ${JSON.stringify(verifyResult.json).slice(0, 200)}`);
    return { ok: false, outcomeClass: 'PERMANENT', trace };
  }
  trace.push('facilitator /verify: valid');
  if (settleResult.json?.success !== true || !settleResult.json?.transaction) {
    trace.push(`facilitator settle did not succeed: ${JSON.stringify(settleResult.json).slice(0, 200)}`);
    return { ok: false, outcomeClass: 'RETRYABLE', trace };
  }
  trace.push(`facilitator /settle: tx ${settleResult.json.transaction}`);
  if (settleResult.json.network && settleResult.json.network !== requirements.network) {
    trace.push(`network mismatch: settled on ${settleResult.json.network}, required ${requirements.network}`);
    return { ok: false, outcomeClass: 'PERMANENT', trace };
  }
  if (settleResult.json.stub) trace.push('NOTE: settlement came from the local stub facilitator, not the chain');
  return { ok: true, outcomeClass: 'ACCEPT', trace };
}

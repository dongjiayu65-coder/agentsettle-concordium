// UNTRUSTED negative run (phase 3): an account that is NOT registered in
// the CIS-8004 Agent Registry (credential 2, created for this test and
// funded with test CCD) tries to buy the resource with a real, validly
// signed live x402 payload. The seller's badge gate must refuse it with
// POLICY before any facilitator verify/settle: no settlement transaction,
// no balance movement, no delivery.
import { readFileSync, writeFileSync } from 'node:fs';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const SELLER = JSON.parse(readFileSync(new URL('./out/account-creation-cred1.json', import.meta.url), 'utf8')).accountAddress;
const ROGUE = JSON.parse(readFileSync(new URL('./out/account-creation-cred2.json', import.meta.url), 'utf8')).accountAddress;

process.env.FACILITATOR_MODE = 'live';
process.env.SETTLEMENT_ASSET = 'CCD';
process.env.SELLER_ADDRESS = SELLER;
process.env.SPENDGUARD_ALLOWLIST = SELLER;

const { AccountAddress } = await import('@concordium/web-sdk');
const { ConcordiumGRPCNodeClient, credentials } = await import('@concordium/web-sdk/nodejs');
const client = new ConcordiumGRPCNodeClient('grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 });

async function snapshot(label) {
  const out = { label };
  for (const [role, addr] of [['rogue', ROGUE], ['seller', SELLER]]) {
    const info = await client.getAccountInfo(AccountAddress.fromBase58(addr));
    out[role] = { ccdMicro: info.accountAmount.microCcdAmount.toString(), nonce: info.accountNonce.toString() };
  }
  console.log('snapshot:', JSON.stringify(out));
  return out;
}

const before = await snapshot('before');

const { startSeller } = await import('../app/seller.mjs');
const { buyResource } = await import('../app/buyer.mjs');
const { CONFIG } = await import('../app/config.mjs');

const server = await startSeller(CONFIG.sellerPort);
console.log(`seller up on :${CONFIG.sellerPort} payTo=${SELLER} asset=CCD (facilitator: live, badge gate: on)`);
console.log(`rogue (unregistered) buyer: ${ROGUE}`);

const r = await buyResource(`http://localhost:${CONFIG.sellerPort}/resource?price=100000`, { payer: ROGUE });
console.log('outcome:', r.outcomeClass);
for (const line of r.trace) console.log('  ', line);

let sellerEntry = null;
if (r.paymentId) {
  const res = await fetch(`http://localhost:${CONFIG.sellerPort}/payments/${r.paymentId}`);
  sellerEntry = await res.json();
  console.log('seller entry status:', sellerEntry.status, '| settle:', JSON.stringify(sellerEntry.settle));
}
server.close();

const after = await snapshot('after');
console.log('rogue CCD delta (micro):', (BigInt(after.rogue.ccdMicro) - BigInt(before.rogue.ccdMicro)).toString());
console.log('seller CCD delta (micro):', (BigInt(after.seller.ccdMicro) - BigInt(before.seller.ccdMicro)).toString());
console.log('rogue nonce delta:', (BigInt(after.rogue.nonce) - BigInt(before.rogue.nonce)).toString());

const refused = r.outcomeClass === 'POLICY' && !sellerEntry?.settle;
writeFileSync(new URL('./out/untrusted-run.json', import.meta.url), JSON.stringify({
  kind: 'untrusted-negative',
  asset: 'CCD',
  rogue: ROGUE,
  seller: SELLER,
  outcome: r.outcomeClass,
  refusedAsPolicy: refused,
  trace: r.trace,
  sellerEntry: sellerEntry ? { status: sellerEntry.status, settle: sellerEntry.settle, decision: sellerEntry.decision } : null,
  before, after,
}, null, 2) + '\n');
console.log('saved scripts/out/untrusted-run.json');
console.log(refused ? 'NEGATIVE CASE PASSED: unregistered agent refused as POLICY, no settlement, no delivery' : 'NEGATIVE CASE FAILED');
process.exit(refused ? 0 : 1);

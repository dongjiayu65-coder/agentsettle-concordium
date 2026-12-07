// TRUSTED end-to-end run (phase 3): two CIS-8004-registered agents trade.
//   negotiate (ask 1.5 EUDemo, buyer opens 0.6, floor 0.8 -> agree 0.9)
//   -> buyer verifies seller badge -> SpendGuard -> x402 payload
//   -> seller verifies buyer badge -> official facilitator /verify + /settle
//   -> verifier double-check (settlement + badge) -> ACCEPT + delivery.
// Balance snapshots before/after and the settlement tx's on-chain status
// are captured; the full trace is saved to scripts/out/trusted-run.json
// (it feeds the demo page).
import { readFileSync, writeFileSync } from 'node:fs';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const META = JSON.parse(readFileSync(`${HIDDEN}/wallet-meta.json`, 'utf8'));
const SELLER = JSON.parse(readFileSync(new URL('./out/account-creation-cred1.json', import.meta.url), 'utf8')).accountAddress;
const BUYER = META.accountAddress;
const REG = JSON.parse(readFileSync(new URL('./out/registry-registration.json', import.meta.url), 'utf8'));

process.env.FACILITATOR_MODE = 'live';
process.env.SETTLEMENT_ASSET = 'EUDemo';
process.env.SELLER_ADDRESS = SELLER;
process.env.SPENDGUARD_ALLOWLIST = SELLER;
process.env.ASK_PRICE_UNITS = '1500000';
process.env.FLOOR_UNITS = '800000';

const { AccountAddress } = await import('@concordium/web-sdk');
const { ConcordiumGRPCNodeClient, credentials } = await import('@concordium/web-sdk/nodejs');
const client = new ConcordiumGRPCNodeClient('grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 });

async function snapshot(label) {
  const out = { label };
  for (const [role, addr] of [['buyer', BUYER], ['seller', SELLER]]) {
    const info = await client.getAccountInfo(AccountAddress.fromBase58(addr));
    const held = (info.accountTokens ?? []).find((t) => (t.id ?? t.tokenId)?.toString() === 'EUDemo');
    out[role] = {
      ccdMicro: info.accountAmount.microCcdAmount.toString(),
      nonce: info.accountNonce.toString(),
      EUDemo: held ? held.state.balance.value.toString() : '0',
    };
  }
  console.log('snapshot:', JSON.stringify(out));
  return out;
}

const before = await snapshot('before');

const { startSeller } = await import('../app/seller.mjs');
const { buyResource } = await import('../app/buyer.mjs');
const { CONFIG } = await import('../app/config.mjs');

const server = await startSeller(CONFIG.sellerPort);
console.log(`seller up on :${CONFIG.sellerPort} payTo=${SELLER} asset=EUDemo (facilitator: live, badge gate: on)`);

const r = await buyResource(`http://localhost:${CONFIG.sellerPort}/resource`, {
  payer: BUYER,
  negotiate: { open: '600000', step: '150000', maxRounds: 5 },
});
console.log('outcome:', r.outcomeClass);
for (const line of r.trace) console.log('  ', line);

let settleTx = null;
let settleEntry = null;
if (r.paymentId) {
  const res = await fetch(`http://localhost:${CONFIG.sellerPort}/payments/${r.paymentId}`);
  settleEntry = await res.json();
  settleTx = settleEntry.settle?.transaction || null;
  console.log('settle entry:', JSON.stringify(settleEntry.settle));
  console.log('seller-side decision trace:');
  for (const line of settleEntry.decision?.trace || []) console.log('  ', line);
}
server.close();

let settleStatus = null;
if (settleTx) {
  const { TransactionHash } = await import('@concordium/web-sdk');
  const status = await client.getBlockItemStatus(TransactionHash.fromHexString(settleTx));
  settleStatus = status.status;
  console.log('settlement tx on-chain status:', settleStatus);
}

const after = await snapshot('after');
console.log('buyer EUDemo delta:', (BigInt(after.buyer.EUDemo) - BigInt(before.buyer.EUDemo)).toString());
console.log('seller EUDemo delta:', (BigInt(after.seller.EUDemo) - BigInt(before.seller.EUDemo)).toString());
console.log('buyer CCD delta (micro):', (BigInt(after.buyer.ccdMicro) - BigInt(before.buyer.ccdMicro)).toString());
console.log('seller CCD delta (micro):', (BigInt(after.seller.ccdMicro) - BigInt(before.seller.ccdMicro)).toString());

writeFileSync(new URL('./out/trusted-run.json', import.meta.url), JSON.stringify({
  kind: 'trusted-e2e',
  asset: 'EUDemo',
  buyer: { address: BUYER, badge: REG.buyer.badge, badgeCaip19: REG.buyer.badgeCaip19, tokenId: REG.buyer.tokenId },
  seller: { address: SELLER, badge: REG.seller.badge, badgeCaip19: REG.seller.badgeCaip19, tokenId: REG.seller.tokenId },
  outcome: r.outcomeClass,
  trace: r.trace,
  sellerDecisionTrace: settleEntry?.decision?.trace || [],
  paymentId: r.paymentId || null,
  settleTx,
  settleStatus,
  before, after,
}, null, 2) + '\n');
console.log('saved scripts/out/trusted-run.json');
process.exit(r.outcomeClass === 'ACCEPT' ? 0 : 1);

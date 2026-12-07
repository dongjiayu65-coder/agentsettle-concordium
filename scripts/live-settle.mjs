// Live settlement run: seller (credential-1 account) + buyer (credential-0
// account) + the OFFICIAL testnet x402 facilitator. No stub anywhere in the
// payment path. Snapshots balances before/after and checks the settlement
// transaction's on-chain status, so the report can cite chain evidence.
//
// Usage:
//   node scripts/live-settle.mjs [ASSET] [PRICE_UNITS]
//   ASSET: CCD (default) or a PLT id such as EUDemo
//   PRICE_UNITS: amount in the asset's smallest units (default 100000)
import { readFileSync } from 'node:fs';

const ASSET = process.argv[2] || 'CCD';
const PRICE = process.argv[3] || '100000';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const META = JSON.parse(readFileSync(`${HIDDEN}/wallet-meta.json`, 'utf8'));
const SELLER = JSON.parse(
  readFileSync(new URL('./out/account-creation-cred1.json', import.meta.url), 'utf8'),
).accountAddress;
const BUYER = META.accountAddress;

process.env.FACILITATOR_MODE = 'live';
process.env.SETTLEMENT_ASSET = ASSET;
process.env.SELLER_ADDRESS = SELLER;
process.env.SPENDGUARD_ALLOWLIST = SELLER;

const { AccountAddress, TokenId } = await import('@concordium/web-sdk');
const { ConcordiumGRPCNodeClient, credentials } = await import('@concordium/web-sdk/nodejs');
const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 },
);

async function snapshot(label) {
  const out = { label };
  for (const [role, addr] of [['buyer', BUYER], ['seller', SELLER]]) {
    const info = await client.getAccountInfo(AccountAddress.fromBase58(addr));
    // Raw smallest units: CcdAmount.microCcdAmount / TokenAmount.value
    // (their toString() renders decimal amounts, which breaks BigInt math).
    out[role] = { ccdMicro: info.accountAmount.microCcdAmount.toString(), nonce: info.accountNonce.toString() };
    if (ASSET !== 'CCD') {
      const held = (info.accountTokens ?? []).find(
        (t) => (t.id ?? t.tokenId)?.toString() === ASSET,
      );
      out[role][ASSET] = held ? held.state.balance.value.toString() : '0';
    }
  }
  console.log('snapshot:', JSON.stringify(out));
  return out;
}

const before = await snapshot('before');

const { startSeller } = await import('../app/seller.mjs');
const { buyResource } = await import('../app/buyer.mjs');
const { CONFIG } = await import('../app/config.mjs');

const server = await startSeller(CONFIG.sellerPort);
console.log(`seller up on :${CONFIG.sellerPort} payTo=${SELLER} asset=${ASSET} price=${PRICE} (facilitator: live)`);

const r = await buyResource(`http://localhost:${CONFIG.sellerPort}/resource?price=${PRICE}`, { payer: BUYER });
console.log('outcome:', r.outcomeClass);
for (const line of r.trace) console.log('  ', line);

let settleTx = null;
if (r.paymentId) {
  const res = await fetch(`http://localhost:${CONFIG.sellerPort}/payments/${r.paymentId}`);
  const entry = await res.json();
  settleTx = entry.settle?.transaction || null;
  console.log('settle entry:', JSON.stringify(entry.settle));
}
server.close();

if (settleTx && !String(settleTx).startsWith('STUB')) {
  const { TransactionHash } = await import('@concordium/web-sdk');
  const status = await client.getBlockItemStatus(TransactionHash.fromHexString(settleTx)).catch((e) => String(e.message || e));
  console.log('on-chain block item status:', typeof status === 'string' ? status : status.status);
  if (typeof status === 'object' && status.outcomes) {
    for (const [bh, o] of Object.entries(status.outcomes)) {
      console.log(`  block ${bh}: result=${o.result?.outcome ?? JSON.stringify(o.result)}`);
    }
  }
}

const after = await snapshot('after');
console.log('buyer CCD delta (micro):', (BigInt(after.buyer.ccdMicro) - BigInt(before.buyer.ccdMicro)).toString());
console.log('seller CCD delta (micro):', (BigInt(after.seller.ccdMicro) - BigInt(before.seller.ccdMicro)).toString());
if (ASSET !== 'CCD') {
  console.log(`buyer ${ASSET} delta:`, (BigInt(after.buyer[ASSET]) - BigInt(before.buyer[ASSET])).toString());
  console.log(`seller ${ASSET} delta:`, (BigInt(after.seller[ASSET]) - BigInt(before.seller[ASSET])).toString());
}
process.exit(r.outcomeClass === 'ACCEPT' ? 0 : 1);

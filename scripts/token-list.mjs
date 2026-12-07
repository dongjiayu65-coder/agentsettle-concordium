// List PLTs on testnet and print details for any EUDemo-like token.
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';

const client = new ConcordiumGRPCNodeClient('grpc.testnet.concordium.com', 20000, credentials.createSsl(), {
  timeout: 15000,
});
const bh = await client.getConsensusStatus().then((ci) => ci.lastFinalizedBlock);
const tokens = [];
for await (const t of client.getTokenList(bh)) tokens.push(t);
console.log('PLT count on testnet:', tokens.length);
for (const t of tokens) {
  const info = await client.getTokenInfo(t, bh);
  const name = info?.name ?? '';
  if (/eudemo|eurq|vchf|demo/i.test(String(t)) || /eudemo|demo/i.test(name)) {
    console.log('MATCH:', t, JSON.stringify(info, (k, v) => (typeof v === 'bigint' ? v.toString() : v)).slice(0, 600));
  }
}
console.log('all token ids:', tokens.join(', '));

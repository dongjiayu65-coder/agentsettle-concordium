// Minimal end-to-end loop (skeleton phase, stub facilitator):
//   scenario 1: 1 EUDemo payment -> guard ok -> verify/settle -> delivered
//   scenario 2: 6 EUDemo payment -> SpendGuard per-payment cap -> POLICY, no payment attempted
//   scenario 3: payTo outside the allowlist -> POLICY, no payment attempted
// Run: node app/demo-loop.mjs
import { spawn } from 'node:child_process';

process.env.FACILITATOR_MODE = process.env.FACILITATOR_MODE || 'stub';
process.env.SELLER_ADDRESS = process.env.SELLER_ADDRESS || 'SELLER_DEMO_ACCOUNT';
process.env.SPENDGUARD_ALLOWLIST = process.env.SPENDGUARD_ALLOWLIST || 'SELLER_DEMO_ACCOUNT';

const { startSeller } = await import('./seller.mjs');
const { buyResource } = await import('./buyer.mjs');
const { CONFIG } = await import('./config.mjs');

const payer = 'BUYER_DEMO_ACCOUNT';
const server = await startSeller(CONFIG.sellerPort);
const base = `http://localhost:${CONFIG.sellerPort}/resource`;
console.log(`seller up on :${CONFIG.sellerPort}, facilitator mode = ${CONFIG.facilitatorMode}\n`);

for (const [name, url] of [
  ['scenario 1: pay 1 EUDemo (within caps)', `${base}?price=1000000`],
  ['scenario 2: pay 6 EUDemo (over per-payment cap)', `${base}?price=6000000`],
]) {
  console.log(`--- ${name} ---`);
  const r = await buyResource(url, { payer });
  console.log('outcome:', r.outcomeClass);
  for (const line of r.trace) console.log('  ', line);
  console.log();
}

// Scenario 3: a separate seller process whose payTo is NOT in the buyer's
// allowlist (config is read at process start, hence the child process).
const roguePort = CONFIG.sellerPort + 1;
const rogue = spawn('node', ['app/run-seller.mjs'], {
  env: {
    ...process.env,
    SELLER_PORT: String(roguePort),
    SELLER_ADDRESS: 'ROGUE_SELLER_ACCOUNT',
    FACILITATOR_MODE: 'stub',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve, reject) => {
  rogue.stdout.on('data', (d) => { if (String(d).includes('seller on')) resolve(); });
  rogue.on('exit', () => reject(new Error('rogue seller exited early')));
  setTimeout(() => reject(new Error('rogue seller start timeout')), 10000);
});
console.log('--- scenario 3: rogue payTo (not in allowlist) ---');
const r3 = await buyResource(`http://localhost:${roguePort}/resource?price=1000000`, { payer });
console.log('outcome:', r3.outcomeClass);
for (const line of r3.trace) console.log('  ', line);
rogue.kill();

server.close();

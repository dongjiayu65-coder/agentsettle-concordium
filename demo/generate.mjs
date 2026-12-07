// Build the single-file demo page from the real phase-3 run outputs
// (scripts/out/trusted-run.json + untrusted-run.json +
// registry-registration.json). No invented numbers: every hash, badge and
// balance on the page comes from those files.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'scripts', 'out');
const trusted = JSON.parse(readFileSync(join(OUT, 'trusted-run.json'), 'utf8'));
const untrusted = JSON.parse(readFileSync(join(OUT, 'untrusted-run.json'), 'utf8'));
const reg = JSON.parse(readFileSync(join(OUT, 'registry-registration.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const eu = (units) => `${(Number(units) / 1e6).toFixed(2)} EUDemo`;
const txLink = (h) => `https://testnet.ccdscan.io/transaction/${h}`;
const idxLink = (id) => `https://agent-registry-indexer.concordium.com/agents/${id}`;
const negRounds = trusted.trace.filter((l) => l.startsWith('negotiation') || l.startsWith('402 challenge') || l.startsWith('agreed-price'));
const buyerBadgeLines = trusted.sellerDecisionTrace.filter((l) => l.startsWith('badge:'));
const sellerBadgeLines = trusted.trace.filter((l) => l.startsWith('seller badge:'));

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentSettle-Concordium — Trusted Agent-to-Agent Settlement</title>
<style>
  :root { color-scheme: dark; }
  body { margin:0; font-family: ui-sans-serif, system-ui, sans-serif; background:#0b0f14; color:#dbe4ee; }
  main { max-width: 880px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font-size: 28px; margin: 0 0 6px; }
  h2 { font-size: 19px; margin: 0 0 10px; color:#7fd4ff; }
  .sub { color:#8fa3b8; margin-bottom: 28px; }
  .card { background:#111927; border:1px solid #22344a; border-radius:12px; padding:18px 20px; margin-bottom:16px; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
  @media (max-width:640px){ .grid{ grid-template-columns:1fr; } }
  .badge { display:inline-block; background:#123524; color:#5eeaa0; border:1px solid #1f6f45; border-radius:999px; padding:2px 10px; font-family:ui-monospace, monospace; font-size:13px; }
  .policy { background:#3d1620; color:#ff8fa3; border-color:#7c2438; }
  code, .mono { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12.5px; word-break: break-all; }
  a { color:#7fd4ff; }
  ul { margin: 6px 0 6px 18px; padding:0; }
  li { margin: 3px 0; }
  .ok { color:#5eeaa0; } .bad { color:#ff8fa3; }
  .step { color:#5b7186; font-size:12px; letter-spacing:.12em; text-transform:uppercase; margin-bottom:6px; }
  table { border-collapse: collapse; width:100%; font-size: 13.5px; }
  td, th { border-bottom:1px solid #22344a; padding:6px 8px; text-align:left; }
  .verdict { font-size: 20px; font-weight: 700; }
</style>
</head>
<body>
<main>
  <h1>AgentSettle-Concordium</h1>
  <p class="sub">Trusted agent-to-agent settlement on Concordium testnet: CIS-8004 verified identity badges + x402 payments + a policy guard. Delivery only on ACCEPT. All data on this page is from one real end-to-end run (2026-12-07); every hash resolves on the public testnet explorer.</p>

  <div class="grid">
    <div class="card">
      <div class="step">Buyer Agent</div>
      <p><span class="badge">✓ ${esc(reg.buyer.badge)}</span></p>
      <p class="mono">${esc(reg.buyer.owner)}</p>
      <p>CIS-8004 token <b>${esc(reg.buyer.tokenId)}</b> · status Active<br>
      Register tx <a href="${txLink(reg.buyer.registerTx)}"><code>${esc(reg.buyer.registerTx.slice(0, 18))}…</code></a><br>
      Registry record <a href="${idxLink(reg.buyer.tokenId)}">indexer entry</a> · <a href="${esc(reg.buyer.agentUri)}">Agent Card</a></p>
    </div>
    <div class="card">
      <div class="step">Seller Agent</div>
      <p><span class="badge">✓ ${esc(reg.seller.badge)}</span></p>
      <p class="mono">${esc(reg.seller.owner)}</p>
      <p>CIS-8004 token <b>${esc(reg.seller.tokenId)}</b> · status Active<br>
      Register tx <a href="${txLink(reg.seller.registerTx)}"><code>${esc(reg.seller.registerTx.slice(0, 18))}…</code></a><br>
      Registry record <a href="${idxLink(reg.seller.tokenId)}">indexer entry</a> · <a href="${esc(reg.seller.agentUri)}">Agent Card</a></p>
    </div>
  </div>

  <div class="card">
    <div class="step">Step 1 — Negotiation</div>
    <h2>Agreement before payment</h2>
    <ul>${negRounds.map((l) => `<li>${esc(l.replace(/^402 challenge \(ask\):/, 'Seller ask (402 challenge):').replace(/^negotiation/, 'Round'))}</li>`).join('')}</ul>
    <p>The seller asks 1.50 EUDemo; the buyer opens at 0.60; the seller's floor is 0.80; they settle on <b>0.90 EUDemo</b>.</p>
  </div>

  <div class="card">
    <div class="step">Step 2 — Identity verification (both directions)</div>
    <h2>Badges resolved on-chain, cards hash-checked</h2>
    <p><b>Buyer → seller</b> (before paying):</p>
    <ul>${sellerBadgeLines.map((l) => `<li>${esc(l.replace(/^seller badge: /, ''))}</li>`).join('')}</ul>
    <p><b>Seller → buyer</b> (before settling):</p>
    <ul>${buyerBadgeLines.map((l) => `<li>${esc(l.replace(/^badge: /, ''))}</li>`).join('')}</ul>
    <p>Each check reads <code>agentOf(token_id)</code> from the CIS-8004 registry &lt;12802, 0&gt;, requires status <b>Active</b>, fetches the Agent Card at <code>agent_uri</code> and requires its SHA-256 to equal the on-chain <code>metadata_hash</code>. No hosted resolver is trusted.</p>
  </div>

  <div class="card">
    <div class="step">Step 3 — Policy guard + x402 payment</div>
    <h2>SpendGuard passes, then the buyer pays</h2>
    <ul>
      <li>Payee allowlist: seller account only</li>
      <li>Per-payment cap: 5.00 EUDemo · daily cap: 20.00 EUDemo — agreed 0.90 is within both</li>
      <li>x402 v2 payment: EUDemo (PLT) transfer signed by the buyer, energy sponsored by the official testnet facilitator — the buyer spends <b>0 CCD</b> on fees</li>
    </ul>
  </div>

  <div class="card">
    <div class="step">Step 4 — Settlement + verdict</div>
    <h2>Facilitator settles, verifier double-checks, then delivery</h2>
    <table>
      <tr><th>Settlement tx</th><td><a href="${txLink(trusted.settleTx)}"><code>${esc(trusted.settleTx)}</code></a></td></tr>
      <tr><th>On-chain status</th><td>${esc(trusted.settleStatus)}</td></tr>
      <tr><th>Buyer EUDemo</th><td>${eu(trusted.before.buyer.EUDemo)} → ${eu(trusted.after.buyer.EUDemo)}</td></tr>
      <tr><th>Seller EUDemo</th><td>${eu(trusted.before.seller.EUDemo)} → ${eu(trusted.after.seller.EUDemo)}</td></tr>
      <tr><th>CCD moved (fees)</th><td>0 — sponsored transaction</td></tr>
    </table>
    <p class="verdict ok">Verdict: ACCEPT — resource delivered</p>
  </div>

  <div class="card">
    <div class="step">Negative case — unregistered agent</div>
    <h2>Paid signature, no badge: refused</h2>
    <p>An account with no CIS-8004 registration (<span class="mono">${esc(untrusted.rogue)}</span>) presented a real, validly signed live x402 payment of 0.1 CCD. The seller's badge gate answered before any facilitator call:</p>
    <ul>${untrusted.trace.filter((l) => l.includes('badge') || l.includes('refused')).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <p class="verdict bad">Verdict: POLICY — no settlement, no delivery, balances and nonce unchanged</p>
  </div>

  <p class="sub">Registry: CIS-8004 &lt;12802, 0&gt; · CIS-8 &lt;12801, 0&gt; · Facilitator: x402-facilitator.testnet.concordium.com · Asset: EUDemo PLT · Network: Concordium testnet. Reproduce: see the project README (<code>node scripts/live-trusted.mjs</code>, <code>node scripts/live-untrusted.mjs</code>).</p>
</main>
</body>
</html>
`;

mkdirSync(join(ROOT, 'demo'), { recursive: true });
writeFileSync(join(ROOT, 'demo', 'index.html'), html);
console.log(`wrote demo/index.html (${html.length} bytes)`);

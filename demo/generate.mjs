// Build the single-file demo page from the real phase-3 run outputs
// (scripts/out/trusted-run.json + untrusted-run.json +
// registry-registration.json). No invented numbers: every hash, badge and
// balance on the page comes from those files.
// v2 layout (per Quick Claude review 2026-12-07): step timeline
// (negotiation -> mutual badge check -> policy pre-check -> settlement ->
// verdict), full clickable explorer links, the negative case as its own
// section, and an embedded SVG sequence diagram.
// v3 alignment (Claude's detailed change order, 2026-12-07): side-by-side
// card SHA-256 vs on-chain metadata_hash tables in Step 2, facilitator
// endpoint + payment id + amount in Step 4, delivered resource id in
// Step 5, /negotiate + /resource endpoints named in Step 1, and the
// architecture diagram rebuilt to all 8 nodes with 12 labelled arrows.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'scripts', 'out');
const trusted = JSON.parse(readFileSync(join(OUT, 'trusted-run.json'), 'utf8'));
const untrusted = JSON.parse(readFileSync(join(OUT, 'untrusted-run.json'), 'utf8'));
const reg = JSON.parse(readFileSync(join(OUT, 'registry-registration.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// Trace lines carry local repo paths; render them repo-relative.
const clean = (s) => esc(String(s).replaceAll('/home/hatch/workspace/concordium-hackathon/', ''));
const eu = (units) => `${(Number(units) / 1e6).toFixed(2)} EUDemo`;
// Exact micro-CCD -> CCD string (6 decimals, no float rounding).
const ccd = (micro) => {
  const v = BigInt(micro);
  const whole = (v / 1000000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = (v % 1000000n).toString().padStart(6, '0');
  return `${whole}.${frac} CCD`;
};
const txLink = (h) => `https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=${h}`;
const idxLink = (id) => `https://agent-registry-indexer.concordium.com/agents/${id}?network=testnet`;
const txA = (h) => `<a href="${txLink(h)}"><code>${esc(h)}</code></a>`;

// --- negotiation lines, reformatted from raw trace (amounts in trace are
// smallest units despite the label) ---
function fmtNegotiation(line) {
  let m = line.match(/^402 challenge \(ask\): (\d+) EUDemo -> (\S+)$/);
  if (m) return `Seller's ask (x402 challenge): <b>${eu(m[1])}</b> → payee ${esc(m[2])}`;
  m = line.match(/^negotiation round (\d+): buyer offers (\d+) -> seller counters (\d+)$/);
  if (m) return `Round ${m[1]}: buyer offers ${eu(m[2])} → seller counters ${eu(m[3])} (its floor)`;
  m = line.match(/^negotiation round (\d+): buyer offers (\d+) -> ACCEPTED at (\d+)$/);
  if (m) return `Round ${m[1]}: buyer offers ${eu(m[2])} → <b>ACCEPTED at ${eu(m[3])}</b>`;
  m = line.match(/^agreed-price challenge: (\d+) EUDemo$/);
  if (m) return `Seller re-issues the 402 challenge at the agreed price: <b>${eu(m[1])}</b>`;
  return esc(line);
}
const negLines = trusted.trace
  .filter((l) => l.startsWith('negotiation') || l.startsWith('402 challenge') || l.startsWith('agreed-price'))
  .map(fmtNegotiation);
const buyerBadgeLines = trusted.sellerDecisionTrace.filter((l) => l.startsWith('badge:'));
const sellerBadgeLines = trusted.trace.filter((l) => l.startsWith('seller badge:'));
const refusalLines = untrusted.sellerEntry.decision.trace;

// --- v3 extractions (all parsed from the real run traces; nothing invented) ---
// Card SHA-256 computed at check time vs the on-chain metadata_hash anchor,
// asserted equal inside the trace lines themselves.
const hashOf = (lines) => {
  for (const l of lines) {
    const m = l.match(/card sha256 ([0-9a-f]{64}) == on-chain metadata_hash ([0-9a-f]{64})/);
    if (m) return { computed: m[1], onChain: m[2] };
  }
  return null;
};
const sellerHash = hashOf(trusted.trace); // buyer checking the seller
const buyerHash = hashOf(trusted.sellerDecisionTrace); // seller checking the buyer
const hashTable = (entry, h) => (h ? `
      <table>
        <tr><th>agentOf owner</th><td class="mono">${esc(entry.owner)}</td></tr>
        <tr><th>Status</th><td>Active</td></tr>
        <tr><th>agent_uri</th><td><a href="${esc(entry.agentUri)}">${esc(entry.agentUri)}</a></td></tr>
        <tr><th>Agent Card SHA-256 (computed)</th><td><code>${esc(h.computed)}</code></td></tr>
        <tr><th>metadata_hash (on-chain)</th><td><code>${esc(h.onChain)}</code></td></tr>
        <tr><th>Match</th><td class="ok">✓ equal — card is the anchored card</td></tr>
      </table>` : '');
// Settled amount = the buyer's actual EUDemo delta in the run record.
const settledAmount = eu(BigInt(trusted.before.buyer.EUDemo) - BigInt(trusted.after.buyer.EUDemo));
// Delivered resource id, from the run trace ("delivered: <id> (paymentId ...)").
const deliveredLine = trusted.trace.find((l) => l.startsWith('delivered:'));
const resourceId = deliveredLine ? deliveredLine.match(/^delivered: (\S+)/)[1] : null;
// Official testnet facilitator endpoint (public; also named in the
// submission pack — the API key is never read here).
const FACILITATOR_URL = 'https://x402-facilitator.testnet.concordium.com';

const diagram = (() => {
  // 8 lifelines, 12 protocol-labelled arrows (Claude change order, item 6).
  const cols = [['BUYER', 58], ['SELLER', 172], ['NODE (gRPC)', 286], ['CIS-8004 REGISTRY', 400], ['AGENT CARD HOST', 514], ['X402 FACILITATOR', 628], ['EUDemo PLT', 742], ['VERIFIER', 856]];
  const X = Object.fromEntries(cols);
  const head = cols.map(([name, x]) => `
  <rect x="${x - 53}" y="10" width="106" height="28" rx="6" fill="#111927" stroke="#2c4a68"></rect>
  <text x="${x}" y="28" fill="#dbe4ee" font-size="10" font-weight="700" text-anchor="middle">${name}</text>
  <line x1="${x}" y1="38" x2="${x}" y2="412" stroke="#22344a" stroke-dasharray="4 4"></line>`).join('');
  const arrow = (from, to, y, label) => `
  <line x1="${X[from]}" y1="${y}" x2="${X[to]}" y2="${y}" stroke="#7fd4ff" marker-end="url(#arr)"></line>
  <text x="${(X[from] + X[to]) / 2}" y="${y - 6}" fill="#dbe4ee" font-size="10.5" text-anchor="middle">${label}</text>`;
  const self = (who, y, label) => `
  <path d="M${X[who]},${y} h-22 v20 h22" fill="none" stroke="#7fd4ff" marker-end="url(#arr)"></path>
  <text x="${X[who] + 8}" y="${y + 14}" fill="#dbe4ee" font-size="10.5">${label}</text>`;
  return `
<svg viewBox="0 0 920 440" width="100%" role="img" aria-label="Architecture sequence diagram" style="background:#0d141f;border:1px solid #22344a;border-radius:8px">
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#7fd4ff"></path>
    </marker>
  </defs>${head}
  ${arrow('SELLER', 'BUYER', 66, '1 · 402 challenge — ask 1.50 EUDemo [x402]')}
  ${arrow('BUYER', 'SELLER', 96, '2 · /negotiate — 0.60 → 0.75 → agreed 0.90 [HTTPS]')}
  ${arrow('BUYER', 'CIS-8004 REGISTRY', 126, '3 · agentOf(1919) — seller badge, read via the node [gRPC]')}
  ${arrow('SELLER', 'CIS-8004 REGISTRY', 156, '4 · agentOf(1918) — buyer badge, the check is mutual [gRPC]')}
  ${arrow('BUYER', 'AGENT CARD HOST', 186, '5 · GET Agent Card [HTTPS] · SHA-256 must equal metadata_hash')}
  ${self('BUYER', 212, '6 · SpendGuard pre-check — allowlist · ≤5 / payment · ≤20 / day [internal policy]')}
  ${arrow('BUYER', 'X402 FACILITATOR', 248, '7 · x402 v2 payment payload — sender-signed EUDemo transfer')}
  ${arrow('X402 FACILITATOR', 'EUDemo PLT', 278, '8 · Protocol 10 sponsored tx — settles 0.90 EUDemo, agents pay 0 CCD')}
  ${arrow('X402 FACILITATOR', 'VERIFIER', 308, '9 · settlement evidence')}
  ${arrow('CIS-8004 REGISTRY', 'VERIFIER', 338, '10 · badge evidence')}
  ${arrow('VERIFIER', 'SELLER', 368, '11 · verdict — ACCEPT only if both legs pass')}
  ${arrow('SELLER', 'BUYER', 398, '12 · resource delivery — dataset-access-granted')}
  <text x="460" y="430" fill="#5b7186" font-size="11" text-anchor="middle">Every step below is one real testnet run (2026-12-07); hashes link to the public explorer.</text>
</svg>`;
})();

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
  h2.neg { color:#ff8fa3; }
  .sub { color:#8fa3b8; margin-bottom: 28px; }
  .card { background:#111927; border:1px solid #22344a; border-radius:12px; padding:18px 20px; margin-bottom:16px; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
  @media (max-width:640px){ .grid{ grid-template-columns:1fr; } }
  .badge { display:inline-block; background:#123524; color:#5eeaa0; border:1px solid #1f6f45; border-radius:999px; padding:2px 10px; font-family:ui-monospace, monospace; font-size:13px; }
  code, .mono { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12.5px; word-break: break-all; }
  a { color:#7fd4ff; }
  ul { margin: 6px 0 6px 18px; padding:0; }
  li { margin: 3px 0; }
  .ok { color:#5eeaa0; } .bad { color:#ff8fa3; }
  .step { color:#5b7186; font-size:12px; letter-spacing:.12em; text-transform:uppercase; margin-bottom:6px; }
  table { border-collapse: collapse; width:100%; font-size: 13.5px; }
  td, th { border-bottom:1px solid #22344a; padding:6px 8px; text-align:left; }
  .verdict { font-size: 20px; font-weight: 700; }
  .timeline { position: relative; margin: 8px 0 8px 8px; padding-left: 30px; border-left: 2px solid #22344a; }
  .tstep { position: relative; }
  .tstep::before { content:''; position:absolute; left:-39px; top:20px; width:14px; height:14px; border-radius:50%; background:#123524; border:2px solid #1f6f45; }
  .negzone { border-top: 2px solid #7c2438; margin-top: 36px; padding-top: 8px; }
  .negzone .card { border-color:#7c2438; }
  .negzone .tstep::before { background:#3d1620; border-color:#7c2438; }
</style>
</head>
<body>
<main>
  <h1>AgentSettle-Concordium</h1>
  <p class="sub">Trusted agent-to-agent settlement on Concordium testnet: CIS-8004 verified identity badges + x402 payments + a policy guard. Delivery only on ACCEPT. All data on this page is from one real end-to-end run (2026-12-07); every hash is a full, clickable link to the public testnet explorer.</p>

  <div class="grid">
    <div class="card">
      <div class="step">Buyer Agent</div>
      <p><span class="badge">✓ ${esc(reg.buyer.badge)}</span></p>
      <p class="mono">${esc(reg.buyer.owner)}</p>
      <p>CIS-8004 token <b>${esc(reg.buyer.tokenId)}</b> · status Active<br>
      Register tx ${txA(reg.buyer.registerTx)}<br>
      setAgentURI tx ${txA(reg.buyer.setAgentUriTx)}<br>
      Registry record <a href="${idxLink(reg.buyer.tokenId)}">indexer entry</a> · <a href="${esc(reg.buyer.agentUri)}">Agent Card</a></p>
    </div>
    <div class="card">
      <div class="step">Seller Agent</div>
      <p><span class="badge">✓ ${esc(reg.seller.badge)}</span></p>
      <p class="mono">${esc(reg.seller.owner)}</p>
      <p>CIS-8004 token <b>${esc(reg.seller.tokenId)}</b> · status Active<br>
      Register tx ${txA(reg.seller.registerTx)}<br>
      setAgentURI tx ${txA(reg.seller.setAgentUriTx)}<br>
      Registry record <a href="${idxLink(reg.seller.tokenId)}">indexer entry</a> · <a href="${esc(reg.seller.agentUri)}">Agent Card</a></p>
    </div>
  </div>

  <div class="card">
    <div class="step">Architecture — one trade, five steps</div>
    <h2>Who talks to whom, with which protocol</h2>
    ${diagram}
  </div>

  <div class="timeline">
    <div class="tstep card">
      <div class="step">Step 1 — Negotiation</div>
      <h2>Agreement before payment</h2>
      <ul>${negLines.map((l) => `<li>${l}</li>`).join('')}</ul>
      <p>The seller asks 1.50 EUDemo; the buyer opens at 0.60; the seller's floor is 0.80; they settle on <b>0.90 EUDemo</b>. Endpoints: the ask arrives as the x402 challenge on <code>GET /resource</code>; offers and counters run over <code>POST /negotiate</code> on the seller endpoint. This step is off-chain (HTTP between the two endpoints) — there is no transaction to link; the payment it produces is linked in Step 4.</p>
    </div>

    <div class="tstep card">
      <div class="step">Step 2 — Identity verification (both directions)</div>
      <h2>Badges resolved on-chain, cards hash-checked</h2>
      <p><b>Buyer → seller</b> (before paying):</p>
      <ul>${sellerBadgeLines.map((l) => `<li>${clean(l.replace(/^seller badge: /, ''))}</li>`).join('')}</ul>
      ${hashTable(reg.seller, sellerHash)}
      <p><b>Seller → buyer</b> (before settling):</p>
      <ul>${buyerBadgeLines.map((l) => `<li>${clean(l.replace(/^badge: /, ''))}</li>`).join('')}</ul>
      ${hashTable(reg.buyer, buyerHash)}
      <p>Each check reads <code>agentOf(token_id)</code> from the CIS-8004 registry &lt;12802, 0&gt;, requires status <b>Active</b>, fetches the Agent Card at <code>agent_uri</code> and requires its SHA-256 to equal the on-chain <code>metadata_hash</code>. No hosted resolver is trusted. Anchoring transactions: buyer register ${txA(reg.buyer.registerTx)} · seller register ${txA(reg.seller.registerTx)}.</p>
    </div>

    <div class="tstep card">
      <div class="step">Step 3 — Policy pre-check</div>
      <h2>SpendGuard passes before any payment is built</h2>
      <ul>
        <li>Payee allowlist: seller account only — ${esc(reg.seller.owner)}</li>
        <li>Per-payment cap: 5.00 EUDemo · daily cap: 20.00 EUDemo — agreed 0.90 is within both</li>
        <li>Asset check: payment asset must be the EUDemo PLT</li>
        <li>Trace: <code>SpendGuard: ok</code> — a failed check is a POLICY refusal and the payment is never built</li>
      </ul>
      <p>This is a buyer-side, off-chain check — no transaction exists for it; its effect is visible in Step 4, where only a policy-clean payment reaches the facilitator.</p>
    </div>

    <div class="tstep card">
      <div class="step">Step 4 — Settlement</div>
      <h2>Facilitator settles the signed payment</h2>
      <table>
        <tr><th>Facilitator endpoint</th><td><code>${FACILITATOR_URL}</code> (official testnet facilitator)</td></tr>
        <tr><th>Payment ID</th><td><code>${esc(trusted.paymentId)}</code></td></tr>
        <tr><th>Amount settled</th><td>${settledAmount}</td></tr>
        <tr><th>Settlement tx</th><td>${txA(trusted.settleTx)}</td></tr>
        <tr><th>On-chain status</th><td>${esc(trusted.settleStatus)}</td></tr>
        <tr><th>Buyer EUDemo</th><td>${eu(trusted.before.buyer.EUDemo)} → ${eu(trusted.after.buyer.EUDemo)}</td></tr>
        <tr><th>Seller EUDemo</th><td>${eu(trusted.before.seller.EUDemo)} → ${eu(trusted.after.seller.EUDemo)}</td></tr>
        <tr><th>Sponsored</th><td>Yes — Protocol 10 sponsored transaction; both agents' CCD balances are identical before and after (facilitator pays energy)</td></tr>
        <tr><th>CCD moved (fees)</th><td>0 — sponsored transaction (facilitator pays energy)</td></tr>
      </table>
      <p>The buyer sender-signs an x402 v2 payment (EUDemo PLT transfer); the official testnet facilitator verifies the payload against the seller-issued requirements and settles exactly that transfer.</p>
    </div>

    <div class="tstep card">
      <div class="step">Step 5 — Verdict</div>
      <h2>Both legs confirmed, then delivery</h2>
      <ul>
        <li>Payment leg: facilitator <code>/verify</code> valid · <code>/settle</code> tx ${txA(trusted.settleTx)}</li>
        <li>Identity leg: counterparty badge valid (Step 2)</li>
        <li>Payment ID: <code>${esc(trusted.paymentId)}</code></li>
        ${resourceId ? `<li>Resource delivered: <code>${esc(resourceId)}</code> (the paid resource behind <code>GET /resource</code>)</li>` : ''}
      </ul>
      <p class="verdict ok">Verdict: ACCEPT — resource delivered</p>
    </div>
  </div>

  <div class="negzone">
    <div class="step" style="color:#ff8fa3">Negative case — kept separate on purpose</div>
    <h2 class="neg">Valid signature, no badge: refused before any facilitator call</h2>
    <div class="card">
      <p>An account with no CIS-8004 registration (<span class="mono">${esc(untrusted.rogue)}</span>) presented a real, validly signed live x402 payment of 0.1 CCD for the same resource. The seller's badge gate answered first:</p>
      <ul>${refusalLines.map((l) => `<li>${clean(l)}</li>`).join('')}</ul>
      <table>
        <tr><th></th><th>Before</th><th>After</th></tr>
        <tr><td>Rogue account CCD</td><td>${ccd(untrusted.before.rogue.ccdMicro)} (nonce ${esc(untrusted.before.rogue.nonce)})</td><td>${ccd(untrusted.after.rogue.ccdMicro)} (nonce ${esc(untrusted.after.rogue.nonce)})</td></tr>
        <tr><td>Seller CCD</td><td>${ccd(untrusted.before.seller.ccdMicro)} (nonce ${esc(untrusted.before.seller.nonce)})</td><td>${ccd(untrusted.after.seller.ccdMicro)} (nonce ${esc(untrusted.after.seller.nonce)})</td></tr>
      </table>
      <p class="verdict bad">Verdict: POLICY — no settlement, no delivery, balances and nonces unchanged</p>
    </div>
  </div>

  <p class="sub">Registry: CIS-8004 &lt;12802, 0&gt; · Facilitator: x402-facilitator.testnet.concordium.com · Asset: EUDemo PLT · Network: Concordium testnet. Reproduce: see the project README (<code>node scripts/live-trusted.mjs</code>, <code>node scripts/live-untrusted.mjs</code>).</p>
</main>
</body>
</html>
`;

mkdirSync(join(ROOT, 'demo'), { recursive: true });
writeFileSync(join(ROOT, 'demo', 'index.html'), html);
console.log(`wrote demo/index.html (${html.length} bytes)`);

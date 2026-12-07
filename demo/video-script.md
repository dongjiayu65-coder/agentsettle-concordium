# AgentSettle-Concordium Demo Video Script (2–3 min)

> Style follows the HashKey AgentSettle-HSK script v2: problem-first opening, one happy path, one refusal case given real time, confident close, no apologies for testnet.
> Source data: `scripts/out/trusted-run.json` + `scripts/out/untrusted-run.json` (real run, 2026-12-07) and `demo/index.html`, which renders the same run.
> Recording: screen-record `demo/index.html` scrolling section by section, cutting to the terminal output of `node scripts/live-trusted.mjs` / `live-untrusted.mjs` and to testnet.ccdscan.io for the settlement transaction. If you re-run the scripts, new transactions are produced — update the hashes below (and regenerate the demo page) before recording.

## Storyboard (target ≈ 2:40)

### 0:00–0:20 — Opening: the problem
- Visual: demo page title card, then the two agent cards.
- Narration: "Agents can already pay each other. What they can't do is prove who stands behind the other agent — so every payment is a leap of faith. AgentSettle-Concordium removes the leap: on Concordium, both agents carry a verified on-chain identity badge, and neither side trades with an agent it cannot verify."

### 0:20–0:45 — The agents and their badges
- Visual: buyer/seller cards on the demo page; zoom the badge strings; cut to the registry indexer entries.
- Narration: "Both agents are registered in the CIS-8004 Agent Registry on Concordium testnet. The buyer is token 1918, badge JyP9WGLc5rCwmD3EQMjZ5. The seller is token 1919, badge JyP9WHS61shsbLGvdcUtS. Each badge resolves on-chain to an owner account, an Active status, and a SHA-256 hash that anchors the agent's public Agent Card. A verified human stands behind the account — the badge proves it without naming them."
- On-screen captions: `CIS-8004 registry <12802, 0>` · `CIS-8 <12801, 0>` · badge strings.

### 0:45–1:05 — Negotiation
- Visual: demo page Step 1; terminal negotiation rounds.
- Narration: "The seller asks one point five EUDemo for dataset access. The buyer opens at zero point six; the seller counters at its floor, zero point eight; at zero point nine they agree. Agreement comes first — only then does money move."

### 1:05–1:35 — Badge verification, both directions
- Visual: demo page Step 2; the two hash-comparison lines highlighted.
- Narration: "Before paying, the buyer resolves the seller's badge directly against the chain: registered, Active, and the Agent Card it fetches hashes to exactly the value anchored on-chain. The seller runs the same check on the buyer before it settles. No hosted resolver is trusted — every fact is re-read from the registry contract. If either check fails, there is no trade. That's the rule, and in a minute you'll see it bite."

### 1:35–2:00 — Guard, payment, settlement
- Visual: demo page Steps 3–4; ccdscan page for the settlement transaction.
- Narration: "The buyer's SpendGuard enforces its own policy — allowlisted payee, five EUDemo per payment, twenty per day. Then the buyer pays over x402: a sponsored transaction, so the facilitator covers the energy and the buyer spends zero CCD on fees. Settlement transaction 6dd59f63…fcaee16 — finalized on testnet; zero point nine EUDemo moved, and only after the verifier confirmed both legs — settlement and badge — did the seller deliver. Verdict: ACCEPT."

### 2:00–2:30 — The refusal case (give it time; pause between sentences)
- Visual: demo page negative-case card; terminal output of the untrusted run.
- Narration: "Now the important part. A third account — funded, with a perfectly valid signature — tries to buy the same resource. It has no badge. The seller's gate answers before the facilitator is ever called: POLICY. No settlement. No delivery. Its balance and nonce never move. Paying is easy; proving you should be paid is the product."

### 2:30–2:45 — Close
- Visual: demo page footer + repo README.
- Narration: "AgentSettle-Concordium: CIS-8004 identity, x402 payments, policy-guarded delivery — agent commerce where both sides are accountable. Everything you saw runs on Concordium testnet, and every hash resolves in the public explorer."

## Pre-recording checklist
1. One source of truth: record either the committed `demo/index.html` + the hashes in this script, or re-run both scripts, re-run `node demo/generate.mjs`, and update the hashes here. Never mix runs.
2. Settlement tx in this script: `6dd59f63d3007b7b99130cb6c455cab16d20c921bad8f6296fcd9d3b7fcaee16` (EUDemo 0.9, finalized). Register txs: buyer `f4b37019592c8e161b12ecde0e516c1cd2119c69d21efac77e62979329ffd0c3`, seller `48db92ace801299e763b646b6f04f618e46c8cb2a1d203e34f49e7388fed9f5a`.
3. The Agent Card links on the demo page point at the public repo paths; they resolve once the repo is published (submission step). The badge checks in the video are shown from the terminal traces, which are chain-verified regardless.

## Not covered in the video (by design)
- Mainnet identity verification via a real IDP — that is the written path-to-mainnet in the submission, not a demo claim.
- CIS-8 cross-chain key binding — implemented in the registry design, not exercised in this run; don't claim it on camera.

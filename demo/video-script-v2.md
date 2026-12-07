# AgentSettle-Concordium Demo Video Script v2 (2–3 min) — refusal-first cut

> v2 change vs v1: the narrative is inverted per the Quick Claude review (2026-12-07). The refusal case is now the cold open (first ~30 seconds); the film then rewinds and walks the full happy path, and closes by pointing back at the refusal. Total target stays ≈ 2:40.
> Style follows the HashKey AgentSettle-HSK script v2: confident, no apologies for testnet.
> Source data: `scripts/out/trusted-run.json` + `scripts/out/untrusted-run.json` (real run, 2026-12-07) and `demo/index.html`, which renders the same run as a step timeline.
> Recording: screen-record `demo/index.html` (negative-case section first, then scroll the timeline top to bottom), cutting to the terminal output of `node scripts/live-untrusted.mjs` / `live-trusted.mjs` and to testnet.ccdscan.io for the settlement transaction. If you re-run the scripts, new transactions are produced — update the hashes below (and regenerate the demo page) before recording.

## Storyboard (target ≈ 2:40)

### 0:00–0:28 — COLD OPEN: the refusal (lead with the bite)
- Visual: demo page negative-case section full screen; cut to the terminal output of the untrusted run; hold on the POLICY verdict line.
- Narration: "This account did everything right. It is funded. Its payment signature is perfectly valid. And the seller still refused it — before any money moved. Why? It could pay, but it could not prove who it is. No CIS-8004 identity badge, no trade. Balances and nonce: unchanged. That refusal is the product. Now let us rewind and show you the trade that did go through."
- On-screen captions: `POLICY — refused before facilitator verify` · `no settlement · no delivery`.

### 0:28–0:45 — The problem, and the two agents
- Visual: demo page title card, then the two agent cards.
- Narration: "Agents can already pay each other. What they can't do is prove who stands behind the other agent — so every payment is a leap of faith. AgentSettle-Concordium removes the leap: on Concordium, both agents carry a verified on-chain identity badge, and neither side trades with an agent it cannot verify."

### 0:45–1:05 — The badges
- Visual: buyer/seller cards on the demo page; zoom the badge strings; cut to the registry indexer entries.
- Narration: "Both agents are registered in the CIS-8004 Agent Registry on Concordium testnet. The buyer is token 1918, badge JyP9WGLc5rCwmD3EQMjZ5. The seller is token 1919, badge JyP9WHS61shsbLGvdcUtS. Each badge resolves on-chain to an owner account, an Active status, and a SHA-256 hash that anchors the agent's public Agent Card. A verified human stands behind the account — the badge proves it without naming them."
- On-screen captions: `CIS-8004 registry <12802, 0>` · badge strings · register tx links.

### 1:05–1:25 — Negotiation
- Visual: demo page timeline Step 1; terminal negotiation rounds.
- Narration: "The seller asks one point five EUDemo for dataset access. The buyer opens at zero point six; the seller counters at its floor, zero point eight; at zero point nine they agree. Agreement comes first — only then does money move."

### 1:25–1:52 — Badge verification, both directions
- Visual: demo page timeline Step 2; the two hash-comparison lines highlighted.
- Narration: "Before paying, the buyer resolves the seller's badge directly against the chain: registered, Active, and the Agent Card it fetches hashes to exactly the value anchored on-chain. The seller runs the same check on the buyer before it settles. No hosted resolver is trusted — every fact is re-read from the registry contract. If either check fails, there is no trade. That is the same gate you saw bite in the first thirty seconds."

### 1:52–2:18 — Guard, payment, settlement
- Visual: demo page timeline Steps 3–5; ccdscan page for the settlement transaction.
- Narration: "The buyer's SpendGuard enforces its own policy — allowlisted payee, five EUDemo per payment, twenty per day. Then the buyer pays over x402: a sponsored transaction, so the facilitator covers the energy and the buyer spends zero CCD on fees. Settlement transaction 6dd59f63…fcaee16 — finalized on testnet; zero point nine EUDemo moved, and only after the verifier confirmed both legs — settlement and badge — did the seller deliver. Verdict: ACCEPT."

### 2:18–2:40 — Close (point back at the cold open)
- Visual: demo page footer + repo README; brief flash back to the negative-case verdict.
- Narration: "Two agents, one verified trade — and one refusal that never touched the chain. AgentSettle-Concordium: CIS-8004 identity, x402 payments, policy-guarded delivery — agent commerce where both sides are accountable. Everything you saw runs on Concordium testnet, and every hash resolves in the public explorer."

## Pre-recording checklist
1. One source of truth: record either the committed `demo/index.html` + the hashes in this script, or re-run both scripts, re-run `node demo/generate.mjs`, and update the hashes here. Never mix runs.
2. Settlement tx in this script: `6dd59f63d3007b7b99130cb6c455cab16d20c921bad8f6296fcd9d3b7fcaee16` (EUDemo 0.9, finalized). Register txs: buyer `f4b37019592c8e161b12ecde0e516c1cd2119c69d21efac77e62979329ffd0c3`, seller `48db92ace801299e763b646b6f04f618e46c8cb2a1d203e34f49e7388fed9f5a`.
3. The Agent Card links on the demo page point at the public repo paths; they resolve once the repo is published (submission step). The badge checks in the video are shown from the terminal traces, which are chain-verified regardless.
4. The cold open uses the negative-case section of the demo page — record that section first, then scroll back to the top for the rewind.

## Not covered in the video (by design)
- Mainnet identity verification via a real IDP — that is the written path-to-mainnet in the submission, not a demo claim.
- CIS-8 cross-chain key binding — out of scope by design for this scenario (both agents are native Concordium accounts; no external-chain keys are involved). Don't claim it on camera.
- Cryptographic binding of the negotiation — stated openly as a known limitation in the written submission; the video makes no claim about it.

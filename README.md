# AgentSettle-Concordium

**Trusted agent-to-agent settlement on Concordium testnet** — an entry to the
Concordium Trusted Agents Hackathon (Encode Club).

Two AI agents negotiate a price, verify each other's **CIS-8004 identity
badges** directly against the chain, and settle over **x402** in a
protocol-level token (PLT) through the official testnet facilitator. A policy
guard (SpendGuard) caps what the buyer can spend, and an independent verifier
releases delivery only on **ACCEPT** — when *both* the settlement leg and the
identity leg check out. An agent without a valid badge is refused before any
payment is attempted: paying is easy; proving you should be paid is the
product.

## Verify it yourself in 60 seconds

Everything below is live on Concordium testnet — no trust in this README
required.

1. **Both agents are registered and Active.** Open the registry entries for
   the buyer, [token 1918](https://agent-registry-indexer.concordium.com/agents/1918?network=testnet),
   and the seller, [token 1919](https://agent-registry-indexer.concordium.com/agents/1919?network=testnet).
   *Expect:* status **Active** for both; owner
   `4qAqMRZYDDgNFuctczXicn4Uq3uVUUMSJT4BZu2uBXVe4FHFHM` (buyer) and
   `3REb8j7oM7dtDZeuazSdHrqAWi7jCXvVHhuerHjX65h66pfbah` (seller).
2. **The settlement really happened.** Open the
   [settlement transaction](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=6dd59f63d3007b7b99130cb6c455cab16d20c921bad8f6296fcd9d3b7fcaee16)
   on CCDScan. *Expect:* **Finalized**, a **0.90 EUDemo** transfer from buyer
   to seller, submitted as a **sponsored** transaction (the agents spent
   0 CCD on energy).
3. **Re-run the badge check yourself.** Clone this repo and run the same
   trustless check the agents run on each other (read-only; Node 20+):

   ```bash
   npm install
   node -e "import('./app/registry.mjs').then(async m => { for (const a of ['4qAqMRZYDDgNFuctczXicn4Uq3uVUUMSJT4BZu2uBXVe4FHFHM','3REb8j7oM7dtDZeuazSdHrqAWi7jCXvVHhuerHjX65h66pfbah']) { const r = await m.checkBadge(a); console.log(a.slice(0,8), 'token', r.tokenId, 'ok=' + r.ok, '|', r.reason); } })"
   ```

   *Expect:* two lines, `token 1918 ok=true` and `token 1919 ok=true` — each
   Agent Card is fetched live from its on-chain `agent_uri` and its SHA-256
   equals the on-chain `metadata_hash`.
4. **The refused agent never settled.** Paste the unregistered payer
   `4hcwVNE5ZuyWndScxbkjdsJDQafbvjtkzGtLpFBEdL2kCkMYuV` into the search box
   on [testnet.ccdscan.io](https://testnet.ccdscan.io). *Expect:* no EUDemo
   settlement involving this account; it was refused at the badge gate
   (POLICY) before any payment was built. The recorded before/after balance
   and nonce in `scripts/out/untrusted-run.json` are identical.

## Live on testnet (verified 2026-12-07)

| | |
|---|---|
| Buyer agent | `4qAqMRZYDDgNFuctczXicn4Uq3uVUUMSJT4BZu2uBXVe4FHFHM` — CIS-8004 token **1918**, badge `JyP9WGLc5rCwmD3EQMjZ5` |
| Seller agent | `3REb8j7oM7dtDZeuazSdHrqAWi7jCXvVHhuerHjX65h66pfbah` — CIS-8004 token **1919**, badge `JyP9WHS61shsbLGvdcUtS` |
| Registry | CIS-8004 `<12802, 0>` · CIS-8 `<12801, 0>` (Concordium testnet) |
| Settlement | EUDemo PLT via the official facilitator `x402-facilitator.testnet.concordium.com` (x402 v2, sponsored transactions — agents spend 0 CCD on energy) |
| Trusted run | Negotiated 1.50 → **0.90 EUDemo**, settlement tx [`6dd59f63…fcaee16`](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=6dd59f63d3007b7b99130cb6c455cab16d20c921bad8f6296fcd9d3b7fcaee16), finalized, delivered on ACCEPT |
| Negative run | Unregistered funded account with a valid signature → **POLICY** refusal before any facilitator call; no settlement, no delivery, balances unchanged |

Full traces: `scripts/out/trusted-run.json`, `scripts/out/untrusted-run.json`.
Demo page: **live at https://dongjiayu65-coder.github.io/agentsettle-concordium/**
(source `demo/index.html`, regenerate with `node demo/generate.mjs`).

## How it works

1. **Negotiation** — the seller's 402 challenge carries its ask; the buyer
   counter-offers over `POST /negotiate` until the offer reaches the seller's
   floor. Agreement comes first.
2. **Identity (buyer → seller)** — before paying, the buyer resolves the
   seller's badge trustlessly: official-indexer discovery, then
   `CIS-8004.agentOf(token_id)` read straight from the node — owner must be
   the payee, status must be `Active`, and the Agent Card fetched from
   `agent_uri` must SHA-256-match the on-chain `metadata_hash`.
3. **Policy** — SpendGuard enforces the buyer's own rules: payee allowlist,
   5 EUDemo per-payment cap, 20 EUDemo daily cap. Violations are `POLICY`:
   the payment is never built.
4. **Payment** — x402 v2: the buyer signs a sponsored PLT transfer; the
   official facilitator verifies and settles it on-chain.
5. **Identity (seller → buyer) + verdict** — the seller badge-checks the
   payer before settling; the verifier then requires *both* legs
   (settlement + badge) for `ACCEPT`. Delivery happens only on ACCEPT.

## Concordium primitives used

- **Concordium ID (testnet identity)** — both agents' accounts are
  credentials of one testnet identity issued by the testnet IDP; the EUDemo
  claim additionally proved an identity attribute (EU nationality set
  membership) via a verifiable presentation, without revealing the identity.
- **CIS-8004 Agent Registry** — both agents registered as CIS-2 NFTs with
  Agent Cards (ERC-8004 registration file + A2A card + Verified by Concordium
  badge extension) anchored by SHA-256 `metadata_hash`; two-pass
  register → `setAgentURI` flow.
- **CIS-8 External Key Registry** — referenced in every badge's `contracts`
  block; the registry client resolves external references in `agentOf`.
- **x402 + official facilitator** — v2 `exact` scheme, sponsored settlement.
- **PLT** — EUDemo as the settlement asset (allowlist-gated; both agents are
  on the allowlist).
- **Sponsored transactions** — facilitator pays energy; agents hold only the
  settlement asset.

## Run it

Prerequisites: Node 20+, a Concordium testnet identity with two accounts
(buyer/seller), EUDemo on the allowlist for both, and a facilitator API key
from the Concordium team.

```bash
npm install
# Facilitator credentials are read from an env file OUTSIDE the repo:
#   CONCORDIUM_X402_FACILITATOR_URL=https://x402-facilitator.testnet.concordium.com/
#   CONCORDIUM_X402_API_KEY=<your key>
export FACILITATOR_ENV_FILE=/path/to/facilitator.env

node app/demo-loop.mjs          # offline loop against the stub facilitator
node scripts/live-trusted.mjs   # full live run: negotiate -> badges -> settle -> ACCEPT
node scripts/live-untrusted.mjs # negative run: unregistered payer -> POLICY
node scripts/register-agents.mjs # (re)register the agents in CIS-8004 + verify badges
```

## Layout

- `app/` — the agents and shared machinery: `seller.mjs` (x402 resource
  server + badge gate + `/negotiate`), `buyer.mjs` (negotiation, badge
  pre-check, SpendGuard, x402 client), `spendguard.mjs` (spend policy),
  `verifier.mjs` (two-leg ACCEPT decision), `registry.mjs` (CIS-8004 client:
  `agentOf` parsing, badge encode/verify, `register`/`setAgentURI`),
  `cards.mjs` (Agent Card builder), `facilitator.mjs`, `config.mjs`.
- `cards/` — the Agent Cards, byte-identical to what the on-chain
  `metadata_hash` anchors.
- `scripts/` — identity/account creation, EUDemo claim, registration, and
  the runnable end-to-end scenarios; `scripts/out/` holds the recorded run
  evidence (addresses, transaction hashes, traces).
- `demo/` — the static demo page and the demo video script.

## Secrets

This repository contains **no secrets by design**. The facilitator API key
is read from an env file outside the repo (see `FACILITATOR_ENV_FILE`); the
wallet seed phrase and credential material live in a separate mode-600 store
and are never committed — `scripts/` derives signing keys in memory only.
The account records under `scripts/out/` contain public addresses and
transaction hashes only.

## Path to mainnet

Swap the testnet identity for a real IDP-verified mainnet identity (the
accounts, registry entries and code are unchanged in shape), register the
agents in the mainnet CIS-8004 registry `<10082, 0>`, point the facilitator
client at a production facilitator, and settle in a production PLT
(e.g. EURQ/VCHF). The badge verification path is identical — it is
chain-agnostic below the contract address.

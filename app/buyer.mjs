// Buyer agent — discovers a paid resource, optionally negotiates the price,
// verifies the seller's CIS-8004 badge, enforces SpendGuard BEFORE any
// payment is built, then pays through the x402 flow.
// Payload construction:
//  - stub facilitator mode: builds the x402 v2 envelope with a clearly marked
//    placeholder signed transaction, so the loop can run offline.
//  - live mode: @x402/concordium's ExactConcordiumScheme builds a V1
//    sponsored transaction (facilitator pays energy) and sender-signs it with
//    the payer account's key, derived in memory from the HD wallet seed kept
//    in the goal's hidden_files. Any project account (credential 0, 1, 2, ...)
//    can be the payer; the credential is resolved from the local account
//    records. The seed never leaves this process.
import { checkSpendGuard, recordSpend } from './spendguard.mjs';
import { checkBadge } from './verifier.mjs';
import { CONFIG } from './config.mjs';
import { readFileSync, existsSync } from 'node:fs';
import {
  ConcordiumHdWallet,
  buildBasicAccountSigner,
  AccountAddress,
} from '@concordium/web-sdk';
import { ExactConcordiumScheme } from '@x402/concordium/exact/client';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const OUT = new URL('../scripts/out/', import.meta.url).pathname;

function credForPayer(meta, payer) {
  if (payer === meta.accountAddress) return meta.credentialCounter;
  for (const cred of [1, 2, 3]) {
    const f = `${OUT}account-creation-cred${cred}.json`;
    if (existsSync(f) && JSON.parse(readFileSync(f, 'utf8')).accountAddress === payer) return cred;
  }
  throw new Error(`live buyer has no local credential record for payer ${payer}`);
}

function loadBuyerScheme(payer) {
  const meta = JSON.parse(readFileSync(`${HIDDEN}/wallet-meta.json`, 'utf8'));
  const cred = credForPayer(meta, payer);
  const phrase = readFileSync(meta.phraseFile, 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .join(' ')
    .trim();
  const wallet = ConcordiumHdWallet.fromSeedPhrase(phrase, 'Testnet');
  const signingKey = wallet
    .getAccountSigningKey(meta.identityProviderIndex, meta.identityIndex, cred)
    .toString('hex');
  return new ExactConcordiumScheme({
    accountAddress: AccountAddress.fromBase58(payer),
    signer: buildBasicAccountSigner(signingKey),
  });
}

const schemeCache = new Map();
async function buildLivePayload(payer, requirements) {
  if (!schemeCache.has(payer)) schemeCache.set(payer, loadBuyerScheme(payer));
  const scheme = schemeCache.get(payer);
  const { payload } = await scheme.createPaymentPayload(2, requirements);
  // x402 v2 PaymentPayload envelope (PaymentPayloadV2Schema): the official
  // facilitator reads `accepted` + `payload.signedTransaction`.
  return { x402Version: 2, accepted: requirements, payload };
}

function buildStubPayload(payer, requirements) {
  return {
    x402Version: 2,
    scheme: 'exact',
    network: requirements.network,
    payload: {
      from: payer,
      to: requirements.payTo,
      amount: requirements.maxAmountRequired,
      asset: requirements.asset,
      signedTx: 'STUB_UNSIGNED_V1_TX',
    },
  };
}

const BADGE_CHECK_ON = () => CONFIG.facilitatorMode === 'live' || process.env.BADGE_CHECK === 'on';

// negotiate: { open: '<units>', step: '<units>', maxRounds: n } — the buyer
// opens at `open`, raises by `step` each round, and stops at the seller's
// floor. Returns the agreed price units as a string.
async function negotiatePrice(baseUrl, { open, step, maxRounds = 5 }, trace) {
  const negUrl = new URL('/negotiate', baseUrl).toString();
  let offer = BigInt(open);
  for (let round = 1; round <= maxRounds; round++) {
    const res = await fetch(negUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ offer: offer.toString() }),
    });
    const body = await res.json();
    if (body.accepted) {
      trace.push(`negotiation round ${round}: buyer offers ${offer} -> ACCEPTED at ${body.agreedPrice}`);
      return body.agreedPrice;
    }
    trace.push(`negotiation round ${round}: buyer offers ${offer} -> seller counters ${body.counter}`);
    offer += BigInt(step);
  }
  return null;
}

export async function buyResource(url, { payer, negotiate = null }) {
  const trace = [];
  let first = await fetch(url);
  if (first.status !== 402) {
    return { outcomeClass: 'ERROR', trace: [`expected 402, got ${first.status}`] };
  }
  let challenge = await first.json();
  let requirements = challenge.accepts?.[0];
  if (!requirements) return { outcomeClass: 'ERROR', trace: ['402 without accepts[]'] };
  trace.push(`402 challenge (ask): ${requirements.maxAmountRequired} ${requirements.asset} -> ${requirements.payTo}`);
  let payUrl = url;

  if (negotiate) {
    const agreed = await negotiatePrice(url, negotiate, trace);
    if (agreed == null) {
      return { outcomeClass: 'POLICY', trace: [...trace, 'negotiation failed: no agreement within maxRounds'], requirements };
    }
    payUrl = `${url}${url.includes('?') ? '&' : '?'}price=${agreed}`;
    first = await fetch(payUrl);
    if (first.status !== 402) return { outcomeClass: 'ERROR', trace: [...trace, `expected 402 at agreed price, got ${first.status}`] };
    challenge = await first.json();
    requirements = challenge.accepts?.[0];
    if (!requirements) return { outcomeClass: 'ERROR', trace: [...trace, '402 without accepts[] at agreed price'] };
    trace.push(`agreed-price challenge: ${requirements.maxAmountRequired} ${requirements.asset}`);
  }

  // Identity leg (buyer side): never pay an unverified seller.
  if (BADGE_CHECK_ON()) {
    const badge = await checkBadge(requirements.payTo);
    for (const line of badge.trace || []) trace.push(`seller badge: ${line}`);
    if (!badge.ok) {
      trace.push(`seller badge check FAILED: ${badge.reason} — refusing to pay (POLICY)`);
      return { outcomeClass: 'POLICY', trace, requirements, badge };
    }
    trace.push(`seller badge: valid (token ${badge.tokenId}, ${badge.badge})`);
  }

  const guard = checkSpendGuard(payer, requirements);
  if (!guard.ok) {
    trace.push(`SpendGuard refused: ${guard.reason}`);
    return { outcomeClass: guard.outcomeClass, trace, requirements };
  }
  trace.push('SpendGuard: ok');

  const payload =
    CONFIG.facilitatorMode === 'live'
      ? await buildLivePayload(payer, requirements)
      : buildStubPayload(payer, requirements);
  const res = await fetch(payUrl, {
    headers: { 'payment-signature': Buffer.from(JSON.stringify(payload)).toString('base64') },
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 200 && body.resource) {
    recordSpend(guard.key, BigInt(requirements.maxAmountRequired));
    trace.push(`delivered: ${body.resource} (paymentId ${body.paymentId})`);
    if (body.decision?.trace) trace.push(...body.decision.trace);
    return { outcomeClass: 'ACCEPT', trace, paymentId: body.paymentId, body };
  }
  trace.push(`seller did not deliver: HTTP ${res.status} ${JSON.stringify(body).slice(0, 200)}`);
  if (body.decision?.trace) trace.push(...body.decision.trace);
  return { outcomeClass: body.decision?.outcomeClass || 'RETRYABLE', trace, body, paymentId: body.paymentId };
}

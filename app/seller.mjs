// Seller agent — paid resource server speaking x402 v2, with a CIS-8004
// badge gate and a simple price-negotiation endpoint.
// GET /resource without a PAYMENT-SIGNATURE header -> 402 + paymentRequirements
// (the seller's ask). POST /negotiate {offer} -> counter at the floor until
// the offer reaches it, then {accepted, agreedPrice}.
// Retry with a payload -> counterparty badge check (the payer must be a
// registered, Active CIS-8004 agent whose Agent Card matches its on-chain
// hash) -> facilitator /verify -> /settle -> verifier double-check
// (settlement + badge) -> resource delivered only on ACCEPT. A failed badge
// check is a POLICY refusal: no verify, no settle, no delivery.
// Mirrors the HashKey Coordinator's /payments + /explain bookkeeping so
// decisions stay auditable.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { CONFIG } from './config.mjs';
import { createFacilitatorClient } from './facilitator.mjs';
import { verifySettlement, checkBadge } from './verifier.mjs';

const facilitator = createFacilitatorClient();
const payments = new Map(); // paymentId -> { requirements, status, decision, settle, payer, badge }

// Badge gate is on whenever real money movement is possible (live
// facilitator) or when explicitly requested; the offline stub loop uses
// demo account strings that are not chain accounts.
const BADGE_GATE_ON = CONFIG.facilitatorMode === 'live' || process.env.BADGE_CHECK === 'on';

// Negotiation: the 402 challenge carries the ask; /negotiate counters at
// the floor. Units are the settlement asset's smallest units.
const ASK_UNITS = process.env.ASK_PRICE_UNITS || '1500000'; // ask 1.5
const FLOOR_UNITS = BigInt(process.env.FLOOR_UNITS || '800000'); // floor 0.8

// In live mode the x402 client scheme requires requirements.extra.feePayer to
// be the facilitator's sponsor account, which the facilitator announces via
// GET /supported. Fetched once at startup. Stub mode uses a placeholder.
let feePayer = CONFIG.facilitatorMode === 'live' ? null : 'STUB_FEEPAYER';
async function ensureFeePayer() {
  if (feePayer) return;
  const s = await facilitator.supported();
  feePayer = s.json?.kinds?.[0]?.extra?.feePayer || null;
  if (!feePayer) throw new Error('live facilitator /supported returned no extra.feePayer');
}

function json(res, code, obj, extraHeaders = {}) {
  res.writeHead(code, { 'content-type': 'application/json', ...extraHeaders });
  res.end(JSON.stringify(obj, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

function buildRequirements(priceUnits) {
  return {
    scheme: 'exact',
    network: CONFIG.network,
    asset: CONFIG.asset,
    payTo: CONFIG.sellerAddress,
    // x402 v2 field (`amount`) consumed by the client scheme and the official
    // facilitator; `maxAmountRequired` (v1 name) kept for SpendGuard and the
    // local stub checks. The facilitator's zod schema strips unknown fields.
    amount: String(priceUnits),
    maxAmountRequired: String(priceUnits),
    resource: '/resource',
    description: 'AgentSettle-Concordium demo resource (dataset access)',
    mimeType: 'application/json',
    maxTimeoutSeconds: 300,
    extra: { feePayer },
  };
}

// Who is paying? Stub payloads carry payload.from; live payloads carry the
// sender-signed V1 transaction whose header names the sender account.
export function payerFromPayload(payload) {
  if (payload?.payload?.from) return payload.payload.from;
  const st = payload?.payload?.signedTransaction;
  if (st) {
    try {
      const obj = typeof st === 'string' ? JSON.parse(st) : st;
      const sender = obj?.header?.sender;
      if (typeof sender === 'string') return sender;
      if (sender && typeof sender === 'object') return sender.address || sender.base58 || null;
    } catch { /* fall through */ }
  }
  return null;
}

export async function startSeller(port = CONFIG.sellerPort) {
  await ensureFeePayer();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    try {
      if (req.method === 'POST' && url.pathname === '/negotiate') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const offer = BigInt(body.offer ?? '0');
        if (offer >= FLOOR_UNITS) {
          return json(res, 200, { accepted: true, agreedPrice: offer.toString(), asset: CONFIG.asset });
        }
        return json(res, 200, { accepted: false, counter: FLOOR_UNITS.toString(), asset: CONFIG.asset });
      }
      if (req.method === 'GET' && url.pathname === '/resource') {
        const price = url.searchParams.get('price') || ASK_UNITS;
        const requirements = buildRequirements(price);
        const sig = req.headers['payment-signature'];
        if (!sig) {
          return json(res, 402, {
            x402Version: 2,
            error: 'payment required',
            accepts: [requirements],
          });
        }
        let payload;
        try {
          payload = JSON.parse(Buffer.from(sig, 'base64').toString('utf8'));
        } catch {
          return json(res, 400, { error: 'undecodable PAYMENT-SIGNATURE header' });
        }
        const paymentId = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
        const payer = payerFromPayload(payload);

        // Identity leg first: an unregistered or unverifiable payer is a
        // POLICY refusal — the payment is never verified or settled.
        let badgeResult = null;
        if (BADGE_GATE_ON) {
          badgeResult = payer
            ? await checkBadge(payer)
            : { checked: true, ok: false, reason: 'payer account could not be determined from payload', trace: [] };
          if (!badgeResult.ok) {
            const decision = {
              ok: false,
              outcomeClass: 'POLICY',
              trace: [
                `counterparty badge check for payer ${payer}: FAILED — ${badgeResult.reason}`,
                ...(badgeResult.trace || []).map((l) => `badge: ${l}`),
                'refused before facilitator verify: no settlement attempted, no delivery',
              ],
            };
            payments.set(paymentId, { requirements, status: 'POLICY', decision, settle: null, payer, badge: badgeResult });
            return json(res, 402, { x402Version: 2, error: 'counterparty badge check failed', paymentId, decision });
          }
        }

        const verifyResult = await facilitator.verify(payload, requirements);
        let entry = { requirements, status: 'VERIFY_FAILED', decision: null, settle: null, payer, badge: badgeResult };
        if (verifyResult.json?.isValid === true) {
          const settleResult = await facilitator.settle(payload, requirements);
          const decision = verifySettlement({ requirements, verifyResult, settleResult, badgeResult });
          entry = {
            requirements,
            status: decision.outcomeClass === 'ACCEPT' ? 'SETTLED' : decision.outcomeClass,
            decision,
            settle: settleResult.json,
            payer,
            badge: badgeResult,
          };
        } else {
          entry.decision = { ok: false, outcomeClass: 'PERMANENT', trace: [`verify: ${JSON.stringify(verifyResult.json).slice(0, 200)}`] };
        }
        payments.set(paymentId, entry);
        if (entry.status !== 'SETTLED') {
          return json(res, 402, { x402Version: 2, error: 'payment not accepted', paymentId, decision: entry.decision });
        }
        return json(
          res,
          200,
          { resource: 'dataset-access-granted', paymentId, decision: entry.decision },
          { 'payment-response': Buffer.from(JSON.stringify(entry.settle)).toString('base64') },
        );
      }
      const m = url.pathname.match(/^\/payments\/([0-9a-f]{64})(\/explain)?$/);
      if (req.method === 'GET' && m) {
        const entry = payments.get(m[1]);
        if (!entry) return json(res, 404, { error: 'unknown paymentId' });
        if (m[2]) {
          return json(res, 200, {
            paymentId: m[1],
            status: entry.status,
            outcomeClass: entry.decision?.outcomeClass ?? 'RETRYABLE',
            trace: entry.decision?.trace ?? ['not yet settled'],
          });
        }
        return json(res, 200, { paymentId: m[1], ...entry });
      }
      return json(res, 404, { error: 'not found' });
    } catch (e) {
      return json(res, 500, { error: String(e?.message || e) });
    }
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startSeller().then(() => console.log(`seller on :${CONFIG.sellerPort} (facilitator: ${facilitator.mode})`));
}

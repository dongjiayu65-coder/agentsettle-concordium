// Facilitator client — one interface, two modes:
//  - live: the official Concordium testnet x402 facilitator
//    (POST /verify, POST /settle, GET /supported; auth via `x-api-key` header,
//    verified live 2026-12-07: /supported -> x402Version 2, scheme "exact",
//    network ccd:4221332d34e1694168c2a0c0b3fd0f27, feePayer = signer account).
//  - stub: deterministic local stand-in with the same interface, so the
//    buyer/seller loop can run end-to-end before the buyer account holds
//    allowlisted EUDemo. Stub settlements are labelled as such everywhere.
import { CONFIG } from './config.mjs';

function liveClient() {
  const base = CONFIG.facilitatorUrl;
  const headers = { 'content-type': 'application/json', 'x-api-key': CONFIG.facilitatorApiKey };
  async function call(path, method, body) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, json };
  }
  return {
    mode: 'live',
    supported: () => call('/supported', 'GET'),
    verify: (paymentPayload, paymentRequirements) =>
      call('/verify', 'POST', { paymentPayload, paymentRequirements }),
    settle: (paymentPayload, paymentRequirements) =>
      call('/settle', 'POST', { paymentPayload, paymentRequirements }),
  };
}

function stubClient() {
  let counter = 0;
  const wellFormed = (p) =>
    p && p.x402Version === 2 && p.payload && typeof p.payload === 'object';
  return {
    mode: 'stub',
    supported: async () => ({
      status: 200,
      json: {
        kinds: [{ x402Version: 2, scheme: 'exact', network: CONFIG.network, extra: { feePayer: 'STUB_FEEPAYER' } }],
        extensions: [],
        signers: { 'ccd:*': ['STUB_FEEPAYER'] },
      },
    }),
    verify: async (paymentPayload, paymentRequirements) => {
      if (!wellFormed(paymentPayload)) {
        return { status: 200, json: { isValid: false, invalidReason: 'malformed payload (stub)' } };
      }
      if (paymentPayload.payload.amount !== undefined &&
          BigInt(paymentPayload.payload.amount) !== BigInt(paymentRequirements.maxAmountRequired)) {
        return { status: 200, json: { isValid: false, invalidReason: 'amount mismatch (stub)' } };
      }
      return { status: 200, json: { isValid: true, payer: paymentPayload.payload.from || 'STUB_PAYER' } };
    },
    settle: async (paymentPayload) => {
      counter += 1;
      return {
        status: 200,
        json: {
          success: true,
          transaction: `STUB_TX_${counter}`,
          network: CONFIG.network,
          payer: paymentPayload.payload.from || 'STUB_PAYER',
          stub: true,
        },
      };
    },
  };
}

export function createFacilitatorClient(mode = CONFIG.facilitatorMode) {
  return mode === 'live' ? liveClient() : stubClient();
}

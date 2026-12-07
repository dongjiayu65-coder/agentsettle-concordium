// AgentSettle-Concordium — shared config.
// Facilitator endpoint + API key are read from the 600-perm env file kept in
// the goal's hidden_files. The key is only held in memory, never logged.
import { readFileSync } from 'node:fs';

const ENV_FILE =
  process.env.FACILITATOR_ENV_FILE ||
  '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files/facilitator.env';

function loadFacilitatorEnv() {
  const out = {};
  for (const line of readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const fac = loadFacilitatorEnv();

export const CONFIG = {
  facilitatorUrl: (fac.CONCORDIUM_X402_FACILITATOR_URL || '').replace(/\/$/, ''),
  facilitatorApiKey: fac.CONCORDIUM_X402_API_KEY || '',
  // 'stub' = local simulated facilitator (same interface) for the offline loop;
  // 'live' = the official testnet facilitator over HTTPS.
  facilitatorMode: process.env.FACILITATOR_MODE || 'stub',
  // CAIP-2 style network id of Concordium testnet, as reported by the
  // facilitator's GET /supported (verified 2026-12-07).
  network: 'ccd:4221332d34e1694168c2a0c0b3fd0f27',
  // Settlement asset: EUDemo PLT on testnet (on-chain verified 2026-12-07:
  // 6 decimals, allowlist-gated). EURQ / VCHF are the fallback assets.
  asset: process.env.SETTLEMENT_ASSET || 'EUDemo',
  assetDecimals: 6,
  // Agent Cards live in the repo's cards/ directory; until the public repo
  // is published, the badge verifier may serve card bytes from this local
  // mirror of the registered agent_uri (hash check is unaffected).
  cardMirrorDir: process.env.CARD_MIRROR_DIR || new URL('../cards', import.meta.url).pathname,
  // Demo seller (payTo) account. Replace with the project's own seller
  // account address once the wallet account exists on testnet.
  sellerAddress: process.env.SELLER_ADDRESS || 'SELLER_ACCOUNT_TBD',
  sellerPort: Number(process.env.SELLER_PORT || 8791),
};

if (!process.env.CARD_MIRROR_DIR) process.env.CARD_MIRROR_DIR = CONFIG.cardMirrorDir;
if (!process.env.KNOWN_AGENTS_FILE) {
  process.env.KNOWN_AGENTS_FILE = new URL('../scripts/out/known-agents.json', import.meta.url).pathname;
}

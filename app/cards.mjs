// Agent Card builder — one JSON document that is simultaneously an
// ERC-8004 registration file and an A2A v1.0 Agent Card, with the Verified
// by Concordium badge carried as an A2A extension (normative form from
// docs.concordium.com .../agent-card.html and .../concordium-badge.html).
//
// Two-pass flow for a new agent: pass 1 builds the card with
// tokenId/badge = null (the token id does not exist yet); after `register`
// mints the NFT, pass 2 fills in the badge + registrations entry and the
// final bytes are re-anchored on-chain with setAgentURI. The card bytes are
// hashed exactly as written — never re-serialize after hashing.
import { CHAIN_REF, REGISTRY_ADDRESS, CIS8_ADDRESS, badgeShortForm, badgeCaip19 } from './registry.mjs';

export const CARD_BASE_URL =
  process.env.CARD_BASE_URL ||
  'https://raw.githubusercontent.com/dongjiayu65-coder/agentsettle-concordium/main/cards';

export function cardUrl(role) {
  return `${CARD_BASE_URL}/${role}-agent.json`;
}

const REGISTRY_CAIP10 = `ccd:${CHAIN_REF}:${REGISTRY_ADDRESS.index}.0`;
const CIS8_CAIP10 = `ccd:${CHAIN_REF}:${CIS8_ADDRESS.index}.0`;

export function buildAgentCard({ role, ownerAddress, tokenId = null }) {
  const isSeller = role === 'seller';
  const card = {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: isSeller ? 'AgentSettle Seller Agent' : 'AgentSettle Buyer Agent',
    description: isSeller
      ? 'Sells dataset access to other agents over x402 on Concordium testnet. Verifies the buyer\u2019s CIS-8004 badge and the facilitator settlement before delivering; unverified counterparties are refused.'
      : 'Buys dataset access from other agents over x402 on Concordium testnet. SpendGuard-capped (per-payment and daily limits, payee allowlist) and verifies the seller\u2019s CIS-8004 badge before paying.',
    version: '1.0.0',
    provider: { organization: 'AgentSettle-Concordium', url: 'https://github.com/dongjiayu65-coder' },
    supportedInterfaces: [
      { url: cardUrl(role), protocolBinding: 'HTTP+JSON', protocolVersion: '1.0' },
    ],
    capabilities: {
      streaming: false,
      pushNotifications: false,
      extensions: [
        {
          uri: 'https://docs.concordium.com/a2a-extensions/concordium-badge/v1',
          description: 'Verified by Concordium badge — on-chain agent identity in a CIS-8004 registry',
          required: false,
          params: tokenId == null
            ? {
                tokenAddress: null,
                owner: { account: `ccd:${CHAIN_REF}:${ownerAddress}` },
                contracts: { cis8004: REGISTRY_CAIP10, cis8: CIS8_CAIP10 },
                verify: 'Resolve tokenAddress via CIS-8004 agent_of; confirm owner + status is Active + card SHA-256 equals metadata_hash.',
              }
            : {
                tokenAddress: badgeCaip19(tokenId),
                owner: { account: `ccd:${CHAIN_REF}:${ownerAddress}` },
                contracts: { cis8004: REGISTRY_CAIP10, cis8: CIS8_CAIP10 },
                verify: 'Resolve tokenAddress via CIS-8004 agent_of; confirm owner + status is Active + card SHA-256 equals metadata_hash.',
                verification: {
                  service: 'Concordium Agent Registry',
                  verifyUrl: `https://agent-registry-mcp.concordium.com/v1/badge-check/${badgeShortForm(tokenId)}`,
                  mcp: 'https://agent-registry-mcp.concordium.com/mcp',
                  docs: 'https://docs.concordium.com/en/mainnet/technical-reference/agent-registry/concordium-badge.html',
                },
              },
        },
      ],
    },
    defaultInputModes: ['application/json', 'text/plain'],
    defaultOutputModes: ['application/json', 'text/plain'],
    skills: isSeller
      ? [
          { id: 'sell-dataset-access', name: 'Sell dataset access', description: 'Issues an x402 payment challenge and delivers the dataset-access resource after verified settlement.', tags: ['x402', 'payments', 'dataset'] },
          { id: 'verify-counterparty-badge', name: 'Verify counterparty badge', description: 'Resolves a buyer\u2019s CIS-8004 badge on-chain (registration, Active status, Agent Card hash) before accepting its payment.', tags: ['identity', 'cis-8004', 'verification'] },
        ]
      : [
          { id: 'buy-dataset-access', name: 'Buy dataset access', description: 'Negotiates a price, passes SpendGuard policy checks, and pays over x402 with a sponsored transaction.', tags: ['x402', 'payments', 'dataset'] },
          { id: 'verify-counterparty-badge', name: 'Verify counterparty badge', description: 'Resolves a seller\u2019s CIS-8004 badge on-chain (registration, Active status, Agent Card hash) before paying it.', tags: ['identity', 'cis-8004', 'verification'] },
        ],
    services: isSeller
      ? [
          { name: 'A2A', endpoint: cardUrl(role), version: '1.0' },
          { name: 'x402', endpoint: 'http://localhost:8791/resource', version: '2' },
        ]
      : [{ name: 'A2A', endpoint: cardUrl(role), version: '1.0' }],
    x402Support: true,
    active: true,
    registrations: tokenId == null ? [] : [{ agentId: Number(tokenId), agentRegistry: REGISTRY_CAIP10 }],
  };
  return card;
}

// Canonical bytes: 2-space JSON + trailing newline. Whatever bytes this
// returns are the bytes that get hosted and hashed — do not re-format.
export function serializeCard(card) {
  return Buffer.from(JSON.stringify(card, null, 2) + '\n', 'utf8');
}

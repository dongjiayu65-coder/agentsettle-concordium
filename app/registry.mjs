// CIS-8004 Agent Registry client — testnet registry <12802, 0>, CIS-8
// external key registry <12801, 0> (addresses verified on-chain 2026-12-07
// via the hosted MCP contract_info + getInstanceInfo; module refs match the
// precheck record).
//
// Implements the trustless badge verification from the official badge spec
// (docs.concordium.com .../concordium-badge.html):
//   parse badge -> CIS-8004 agentOf(token_id) -> owner / status / agent_uri /
//   metadata_hash -> require status Active -> fetch the Agent Card at
//   agent_uri -> SHA-256(raw bytes) must equal the on-chain metadata_hash.
// No hosted resolver is trusted: every fact below comes from the testnet
// node (grpc.testnet.concordium.com) or from hashing the card ourselves.
//
// Card transport note: the cards' canonical agent_uri points at the public
// repo (cards/ in this project). Until that repo is published, a local
// mirror of the exact same bytes can be supplied via CARD_MIRROR_DIR; the
// mirror is only a transport fallback — the SHA-256 comparison against the
// on-chain anchor is identical either way, and the trace records which
// transport served the bytes.
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import {
  ContractAddress,
  Parameter,
  ReceiveName,
  AccountAddress,
  CcdAmount,
  Energy,
  Transaction,
  TransactionExpiry,
  tokenAddressToBase58,
  tokenAddressFromBase58,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';

export const REGISTRY_ADDRESS = ContractAddress.create(12802n, 0n);
export const CIS8_ADDRESS = ContractAddress.create(12801n, 0n);
export const REGISTRY_NAME = 'CIS-8004';
// CAIP-2 chain reference for Concordium testnet (first 32 hex chars of the
// genesis hash) — same value the official x402 facilitator reports in its
// network id `ccd:4221332d34e1694168c2a0c0b3fd0f27`.
export const CHAIN_REF = '4221332d34e1694168c2a0c0b3fd0f27';

let _client = null;
export function getClient() {
  if (!_client) {
    _client = new ConcordiumGRPCNodeClient(
      'grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 },
    );
  }
  return _client;
}

// ---------- wire helpers (CIS-8004 spec serialization) ----------

function optString(s) {
  if (s == null) return Buffer.from([0]);
  const b = Buffer.from(s, 'utf8');
  const len = Buffer.alloc(4);
  len.writeUInt32LE(b.length);
  return Buffer.concat([Buffer.from([1]), len, b]);
}
function optHash(hex) {
  if (!hex) return Buffer.from([0]);
  return Buffer.concat([Buffer.from([1]), Buffer.from(hex, 'hex')]);
}
function tokenIdParam(tokenId) {
  const b = Buffer.alloc(9);
  b[0] = 8; // TokenIdU64 length prefix
  b.writeBigUInt64LE(BigInt(tokenId), 1);
  return b;
}
export function tokenIdHex(tokenId) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(tokenId));
  return b.toString('hex');
}
export function badgeShortForm(tokenId) {
  return tokenAddressToBase58({ contract: REGISTRY_ADDRESS, id: tokenIdHex(tokenId) });
}
export function badgeCaip19(tokenId) {
  return `ccd:${CHAIN_REF}/cis-2:${badgeShortForm(tokenId)}`;
}
export function parseBadge(badge) {
  const short = String(badge).includes('/cis-2:') ? String(badge).split('/cis-2:')[1] : String(badge);
  const { contract, id } = tokenAddressFromBase58(short);
  const buf = Buffer.from(id, 'hex');
  return { contract, tokenId: buf.readBigUInt64LE(0) };
}

// ---------- AgentView parsing ----------

class Reader {
  constructor(buf) { this.buf = buf; this.off = 0; }
  u8() { return this.buf[this.off++]; }
  u32() { const v = this.buf.readUInt32LE(this.off); this.off += 4; return v; }
  u64() { const v = this.buf.readBigUInt64LE(this.off); this.off += 8; return v; }
  bytes(n) { const v = this.buf.subarray(this.off, this.off + n); this.off += n; return v; }
  string() { const n = this.u32(); return this.bytes(n).toString('utf8'); }
  optString() { return this.u8() === 1 ? this.string() : null; }
  optHash() { return this.u8() === 1 ? this.bytes(32).toString('hex') : null; }
  optTimestamp() { return this.u8() === 1 ? this.u64() : null; }
  optAddress() { return this.u8() === 1 ? AccountAddress.fromBuffer(Buffer.from(this.bytes(32))).address : null; }
  optExtRef() {
    if (this.u8() === 0) return null;
    const index = this.u64();
    const subindex = this.u64();
    const kind = this.u8();
    if (kind !== 0) throw new Error(`unknown ExternalRefKind ${kind}`);
    // CIS-8 ExternalKeyId ::= String namespace, String keyType, Bytestring pubkey
    const namespace = this.string();
    const keyType = this.string();
    const pubkey = this.bytes(this.u32());
    return { contract: { index: index.toString(), subindex: subindex.toString() }, kind: 'Cis8', namespace, keyType, pubkey: Buffer.from(pubkey).toString('hex') };
  }
}

export function parseAgentView(buf) {
  const raw = Buffer.from(buf);
  // Empirically (testnet <12802,0>, verified against tokens 0, 1 and 1918 on
  // 2026-12-07) the return value is: one leading byte (0x01), then the
  // AgentView per the CIS-8004 spec, then a trailing on-chain metadata map
  // (u32 count + MetadataEntry*) that the spec text's AgentView omits but
  // the deployed contract includes. Parse strictly and require full
  // consumption so a layout change fails loudly instead of silently.
  for (const skip of [1, 0]) {
    try {
      return parseAgentViewAt(raw, skip);
    } catch { /* try next offset */ }
  }
  throw new Error('AgentView parse failed at both known offsets');
}

function parseAgentViewAt(raw, skip) {
  const r = new Reader(raw.subarray(skip));
  const lenByte = r.u8();
  if (lenByte !== 8) throw new Error(`bad AgentTokenId length prefix ${lenByte}`);
  const tokenId = r.u64();
  const owner = AccountAddress.fromBuffer(Buffer.from(r.bytes(32))).address;
  const agentUri = r.optString();
  const metadataHash = r.optHash();
  const externalReference = r.optExtRef();
  const agentWallet = r.optAddress();
  const statusByte = r.u8();
  const registeredAt = r.u64();
  const revokedAt = r.optTimestamp();
  const revocationReason = r.optString();
  const metadata = {};
  if (r.off < r.buf.length) {
    const count = r.u32();
    for (let i = 0; i < count; i++) {
      const key = r.string();
      const n = r.u32();
      metadata[key] = Buffer.from(r.bytes(n)).toString('utf8');
    }
  }
  if (r.off !== r.buf.length) throw new Error(`AgentView parse desync: consumed ${r.off}/${r.buf.length}`);
  return {
    tokenId,
    owner,
    agentUri,
    metadataHash,
    externalReference,
    agentWallet,
    status: statusByte === 0 ? 'Active' : statusByte === 1 ? 'Revoked' : `Unknown(${statusByte})`,
    registeredAt: Number(registeredAt),
    revokedAt: revokedAt == null ? null : Number(revokedAt),
    revocationReason,
    metadata,
  };
}

// ---------- read path ----------

export async function agentOf(tokenId) {
  const client = getClient();
  const res = await client.invokeContract({
    contract: REGISTRY_ADDRESS,
    method: ReceiveName.fromString(`${REGISTRY_NAME}.agentOf`),
    parameter: Parameter.fromHexString(tokenIdParam(tokenId).toString('hex')),
  });
  if (res.tag === 'failure') return null; // AgentNotFound (-7200) or other reject
  return parseAgentView(res.returnValue.buffer ?? res.returnValue);
}

// Discovery: account -> token id(s). The testnet registry already holds
// ~1900 agents, so a linear agentOf scan is impractical. Discovery uses
// Concordium's official indexer (agent-registry-indexer.concordium.com) —
// it is a discovery layer only; every fact checkBadge relies on (owner,
// status, metadata_hash) is re-read from the chain via agentOf. If the
// indexer is unreachable, a local known-agents book (JSON mapping account
// -> tokenId, env KNOWN_AGENTS_FILE) is the fallback.
export const INDEXER_URL = process.env.AGENT_INDEXER_URL || 'https://agent-registry-indexer.concordium.com';

export async function findAgentByOwner(accountAddress, trace = []) {
  try {
    const res = await fetch(`${INDEXER_URL}/agents?network=testnet&owner=${accountAddress}`);
    if (!res.ok) throw new Error(`indexer HTTP ${res.status}`);
    const body = await res.json();
    const agents = body.agents || [];
    if (!agents.length) {
      trace.push(`indexer: no registration for ${accountAddress}`);
      return null;
    }
    trace.push(`indexer: ${agents.length} registration(s) for ${accountAddress}: token(s) ${agents.map((a) => a.token_id).join(', ')}`);
    // Verify on-chain; prefer an Active record if several exist.
    let firstView = null;
    for (const a of agents) {
      const view = await agentOf(BigInt(a.token_id));
      if (view && view.owner === accountAddress) {
        if (view.status === 'Active') return view;
        firstView = firstView || view;
      }
    }
    return firstView;
  } catch (e) {
    trace.push(`indexer discovery failed (${e.message}); trying local known-agents book`);
    const bookFile = process.env.KNOWN_AGENTS_FILE;
    if (bookFile && existsSync(bookFile)) {
      const book = JSON.parse(readFileSync(bookFile, 'utf8'));
      const tokenId = book[accountAddress];
      if (tokenId != null) {
        const view = await agentOf(BigInt(tokenId));
        if (view && view.owner === accountAddress) return view;
      }
    }
    return null;
  }
}

export async function getMetadata(tokenId, key) {
  const client = getClient();
  const keyBuf = Buffer.from(key, 'utf8');
  const len = Buffer.alloc(4);
  len.writeUInt32LE(keyBuf.length);
  const param = Buffer.concat([tokenIdParam(tokenId), len, keyBuf]);
  const res = await client.invokeContract({
    contract: REGISTRY_ADDRESS,
    method: ReceiveName.fromString(`${REGISTRY_NAME}.getMetadata`),
    parameter: Parameter.fromHexString(param.toString('hex')),
  });
  if (res.tag === 'failure') return null;
  const buf = Buffer.from(res.returnValue.buffer ?? res.returnValue);
  if (buf[0] === 0) return null;
  const n = buf.readUInt32LE(1);
  return buf.subarray(5, 5 + n);
}

// ---------- badge verification ----------

async function fetchCardBytes(agentUri, trace) {
  try {
    const res = await fetch(agentUri);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    trace.push(`card fetched from ${agentUri} (${bytes.length} bytes)`);
    return bytes;
  } catch (e) {
    const mirrorDir = process.env.CARD_MIRROR_DIR;
    if (mirrorDir) {
      const local = join(mirrorDir, basename(new URL(agentUri).pathname));
      if (existsSync(local)) {
        const bytes = readFileSync(local);
        trace.push(`card fetch failed (${e.message}); served identical bytes from local repo mirror ${local} (transport fallback — hash check below is against the on-chain anchor)`);
        return bytes;
      }
    }
    trace.push(`card fetch failed: ${e.message}`);
    return null;
  }
}

// Full trustless badge check for the agent owned by `accountAddress`.
// ok === true requires: registered in CIS-8004 <12802,0>, status Active,
// agent_uri + metadata_hash present, and SHA-256(card at agent_uri) equal
// to the on-chain metadata_hash.
export async function checkBadge(accountAddress) {
  const trace = [];
  const view = await findAgentByOwner(accountAddress, trace);
  if (!view) {
    trace.push(`no CIS-8004 registration found for ${accountAddress}`);
    return { checked: true, ok: false, reason: 'not registered in CIS-8004 Agent Registry', trace };
  }
  const badge = badgeShortForm(view.tokenId);
  trace.push(`registered: token ${view.tokenId} badge ${badge} owner ${view.owner} status ${view.status}`);
  if (view.status !== 'Active') {
    return { checked: true, ok: false, reason: `agent status is ${view.status}`, tokenId: view.tokenId.toString(), badge, view, trace };
  }
  if (!view.agentUri || !view.metadataHash) {
    return { checked: true, ok: false, reason: 'registration incomplete: agent_uri or metadata_hash missing', tokenId: view.tokenId.toString(), badge, view, trace };
  }
  const cardBytes = await fetchCardBytes(view.agentUri, trace);
  if (!cardBytes) {
    return { checked: true, ok: false, reason: 'agent card could not be fetched', tokenId: view.tokenId.toString(), badge, view, trace };
  }
  const cardHash = createHash('sha256').update(cardBytes).digest('hex');
  const cardHashOk = cardHash === view.metadataHash;
  trace.push(`card sha256 ${cardHash} ${cardHashOk ? '==' : '!='} on-chain metadata_hash ${view.metadataHash}`);
  return {
    checked: true,
    ok: cardHashOk,
    reason: cardHashOk ? 'badge valid: registered, Active, card hash matches on-chain anchor' : 'card hash mismatch',
    tokenId: view.tokenId.toString(),
    badge,
    badgeCaip19: badgeCaip19(view.tokenId),
    owner: view.owner,
    status: view.status,
    agentUri: view.agentUri,
    metadataHash: view.metadataHash,
    cardSha256: cardHash,
    cardHashOk,
    agentWallet: view.agentWallet,
    trace,
  };
}

// ---------- write path (register / setAgentURI) ----------

async function sendUpdate({ senderAddress, signer, receiveName, paramBuf, energy = 60000n }) {
  const client = getClient();
  const info = await client.getAccountInfo(AccountAddress.fromBase58(senderAddress));
  const tx = Transaction.updateContract(
    {
      amount: CcdAmount.fromMicroCcd(0n),
      address: REGISTRY_ADDRESS,
      receiveName: ReceiveName.fromString(receiveName),
      message: Parameter.fromHexString(paramBuf.toString('hex')),
    },
    Energy.create(energy),
  )
    .addMetadata({
      sender: AccountAddress.fromBase58(senderAddress),
      nonce: info.accountNonce,
      expiry: TransactionExpiry.fromDate(new Date(Date.now() + 600_000)),
    })
    .build();
  const signed = await Transaction.sign(tx, signer);
  const hash = await client.sendTransaction(Transaction.finalize(signed));
  await client.waitForTransactionFinalization(hash, 120_000);
  const status = await client.getBlockItemStatus(hash);
  const summary = status?.outcome?.summary;
  if (!summary || summary.transactionType === 'failed' || summary.rejectReason) {
    throw new Error(`${receiveName} rejected on-chain (tx ${hash}): ${summary?.rejectReason?.tag ?? 'unknown'}`);
  }
  return { txHash: hash.toString(), status };
}

// Extract the minted token id from a finalized register transaction. The
// CIS-8004 `Registered` event is its own hex string starting with byte 240
// (0xf0), followed by the AgentTokenId (length byte 8 + u64 LE) and the
// 32-byte owner account. Only strings that start with f0 are considered,
// and the owner bytes must decode to the sender — the transaction payload
// hex (which can contain f0 08 sequences by chance) is never scanned.
export function tokenIdFromRegisterOutcome(status, senderAddress = null) {
  const eventStrings = [];
  const walk = (v) => {
    if (v == null) return;
    if (typeof v === 'string') { eventStrings.push(v); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(status?.outcome?.summary?.events ?? status?.outcomes ?? status);
  for (const t of eventStrings) {
    if (!/^f0[0-9a-f]*$/.test(t) || t.length < 2 + 2 + 16 + 64) continue;
    const buf = Buffer.from(t, 'hex');
    if (buf[1] !== 8) continue;
    const tokenId = buf.readBigUInt64LE(2);
    if (senderAddress) {
      const owner = AccountAddress.fromBuffer(Buffer.from(buf.subarray(10, 42))).address;
      if (owner !== senderAddress) continue;
    }
    return tokenId;
  }
  return null;
}

export async function registerAgent({ senderAddress, signer, agentUri, metadataHashHex, initialMetadata = [] }) {
  const count = Buffer.alloc(4);
  count.writeUInt32LE(initialMetadata.length);
  const entries = initialMetadata.map(({ key, value }) => {
    const kb = Buffer.from(key, 'utf8');
    const kl = Buffer.alloc(4); kl.writeUInt32LE(kb.length);
    const vb = Buffer.isBuffer(value) ? value : Buffer.from(String(value), 'utf8');
    const vl = Buffer.alloc(4); vl.writeUInt32LE(vb.length);
    return Buffer.concat([kl, kb, vl, vb]);
  });
  const param = Buffer.concat([optString(agentUri), optHash(metadataHashHex), Buffer.from([0]), count, ...entries]);
  const { txHash, status } = await sendUpdate({
    senderAddress, signer, receiveName: `${REGISTRY_NAME}.register`, paramBuf: param, energy: 60000n,
  });
  let tokenId = tokenIdFromRegisterOutcome(status, senderAddress);
  if (tokenId == null) {
    const view = await findAgentByOwner(senderAddress);
    tokenId = view?.tokenId ?? null;
  }
  return { txHash, tokenId };
}

export async function setAgentUri({ senderAddress, signer, tokenId, agentUri, metadataHashHex }) {
  const param = Buffer.concat([tokenIdParam(tokenId), optString(agentUri), optHash(metadataHashHex)]);
  const { txHash } = await sendUpdate({
    senderAddress, signer, receiveName: `${REGISTRY_NAME}.setAgentURI`, paramBuf: param, energy: 30000n,
  });
  return { txHash };
}

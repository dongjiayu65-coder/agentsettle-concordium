// Register the buyer (cred 0) and seller (cred 1) agents in the testnet
// CIS-8004 Agent Registry <12802, 0>, following the official two-pass card
// flow:
//   pass 1: build card (badge tokenAddress null) -> sha256 -> register(uri, hash)
//   pass 2: rebuild card with badge + registrations -> sha256 -> setAgentURI
// The final card bytes are written to cards/<role>-agent.json (the exact
// bytes the on-chain metadata_hash anchors) and progress is persisted to
// scripts/out/registry-registration.json after EVERY step, so a crash
// mid-flow resumes instead of double-registering.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { registerAgent, setAgentUri, agentOf, checkBadge, badgeShortForm, badgeCaip19, getMetadata } from '../app/registry.mjs';
import { buildAgentCard, serializeCard, cardUrl } from '../app/cards.mjs';
import { accountByCred } from './lib-accounts.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CARDS_DIR = join(ROOT, 'cards');
const RECORD_FILE = join(ROOT, 'scripts', 'out', 'registry-registration.json');
process.env.CARD_MIRROR_DIR = process.env.CARD_MIRROR_DIR || CARDS_DIR;
mkdirSync(CARDS_DIR, { recursive: true });

const record = existsSync(RECORD_FILE) ? JSON.parse(readFileSync(RECORD_FILE, 'utf8')) : {};
const save = () => writeFileSync(RECORD_FILE, JSON.stringify(record, null, 2) + '\n');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

for (const [role, cred] of [['buyer', 0], ['seller', 1]]) {
  const account = accountByCred(cred);
  console.log(`\n=== ${role} (cred ${cred}) ${account.address} ===`);
  const uri = cardUrl(role);
  let entry = record[role];

  if (!entry?.tokenId) {
    const card1 = serializeCard(buildAgentCard({ role, ownerAddress: account.address, tokenId: null }));
    const hash1 = sha256(card1);
    const reg = await registerAgent({
      senderAddress: account.address,
      signer: account.signer,
      agentUri: uri,
      metadataHashHex: hash1,
      initialMetadata: [{ key: 'agentSettle.role', value: role }],
    });
    if (reg.tokenId == null) throw new Error(`could not determine token id for ${role}`);
    entry = record[role] = {
      cred, owner: account.address, tokenId: reg.tokenId.toString(),
      badge: badgeShortForm(reg.tokenId), badgeCaip19: badgeCaip19(reg.tokenId),
      agentUri: uri, registerTx: reg.txHash, pass1CardSha256: hash1, pass: 1,
    };
    save();
    console.log(`register tx: ${reg.txHash} -> token ${reg.tokenId} badge ${entry.badge}`);
  } else {
    console.log(`register already done: token ${entry.tokenId} (tx ${entry.registerTx})`);
  }

  const tokenId = BigInt(entry.tokenId);
  if (entry.pass < 2) {
    const card2 = serializeCard(buildAgentCard({ role, ownerAddress: account.address, tokenId }));
    const hash2 = sha256(card2);
    writeFileSync(join(CARDS_DIR, `${role}-agent.json`), card2);
    const upd = await setAgentUri({
      senderAddress: account.address, signer: account.signer, tokenId, agentUri: uri, metadataHashHex: hash2,
    });
    entry.setAgentUriTx = upd.txHash;
    entry.cardFile = `cards/${role}-agent.json`;
    entry.cardSha256 = hash2;
    entry.pass = 2;
    save();
    console.log(`setAgentURI tx: ${upd.txHash}`);
  }

  const view = await agentOf(tokenId);
  console.log(`on-chain: status=${view.status} uri=${view.agentUri} hash=${view.metadataHash} wallet=${view.agentWallet}`);
  const roleMeta = await getMetadata(tokenId, 'agentSettle.role');
  console.log(`metadata agentSettle.role = ${roleMeta ? roleMeta.toString('utf8') : '(missing)'}`);

  const check = await checkBadge(account.address);
  console.log(`checkBadge: ok=${check.ok} — ${check.reason}`);
  for (const line of check.trace) console.log('  ', line);
  if (!check.ok) throw new Error(`badge check failed for ${role}`);
}

console.log('\nregistration record:', JSON.stringify(record, null, 2));

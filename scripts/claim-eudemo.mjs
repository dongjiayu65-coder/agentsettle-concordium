// Programmatic EUDemo claim — replicates the allowlist dApp flow without a
// browser wallet:
//   1. Build an account-credential verifiable presentation proving
//      nationality ∈ EU set (our testnet identity has nationality DK) from
//      the local identity object + HD-wallet-derived commitment randomness.
//   2. POST the presentation to the official web3id verifier /v0/verify.
//   3. POST {userAccount, tokenId} to the allowlist backend /distribute and
//      poll /status until completed (backend adds the account to the EUDemo
//      allowlist and mints/transfers 100 EUDemo in one transaction).
// No secrets are printed; attribute values are only logged as tags.
import {
  ConcordiumHdWallet,
  getVerifiablePresentation,
  createAccountDID,
  createAccountCommitmentInputWithHdWallet,
  StatementTypes,
  AccountAddress,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const BACKEND = 'https://allowlistapi.testnet.concordium.com';
const VERIFIER = 'https://web3id-verifier.testnet.concordium.com';
const TOKEN_ID = 'EUDemo';
// EU member states exactly as used by the dApp (includes DK).
const EU_SET = ['AT','BE','BG','CY','CZ','DE','DK','EE','ES','FI','FR','GR','HR','HU','IE','IT','LT','LU','LV','MT','NL','PL','PT','RO','SE','SI','SK'];

const META = JSON.parse(readFileSync(`${HIDDEN}/wallet-meta.json`, 'utf8'));
// Target account: default the buyer (credential 0). `seller` argument claims
// for the credential-1 account instead (same identity, its own credential).
const TARGET = process.argv[2] || 'buyer';
let ACCOUNT, CRED_ID, CRED_INDEX;
if (TARGET === 'seller') {
  const s = JSON.parse(readFileSync(new URL('./out/account-creation-cred1.json', import.meta.url), 'utf8'));
  ACCOUNT = s.accountAddress; CRED_ID = s.credId; CRED_INDEX = s.credNumber;
} else {
  ACCOUNT = META.accountAddress; CRED_ID = META.credentialId; CRED_INDEX = META.credentialCounter;
}
const phrase = readFileSync(META.phraseFile, 'utf8')
  .split('\n').filter((l) => l && !l.startsWith('#')).join(' ').trim();
const idObjectFile = JSON.parse(readFileSync(`${HIDDEN}/identity-object.json`, 'utf8'));
const idObject = idObjectFile.value ?? idObjectFile;

async function jget(url) {
  const res = await fetch(url);
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, json };
}

console.log('account:', ACCOUNT);
console.log('allowlist status before:', JSON.stringify(await jget(`${BACKEND}/token-distribution/allowlist/${ACCOUNT}/${TOKEN_ID}`)));
console.log('backend balance before:', JSON.stringify(await jget(`${BACKEND}/token-distribution/balance/${TOKEN_ID}/${ACCOUNT}`)));

// --- 1. Build the presentation -------------------------------------------
const wallet = ConcordiumHdWallet.fromSeedPhrase(phrase, 'Testnet');
const statement = [
  { type: StatementTypes.AttributeInSet, attributeTag: 'nationality', set: EU_SET },
];
const challenge = randomBytes(32).toString('hex');
const request = {
  challenge,
  credentialStatements: [
    { id: createAccountDID('Testnet', CRED_ID), statement },
  ],
};
const commitmentInput = createAccountCommitmentInputWithHdWallet(
  statement,
  META.identityProviderIndex,
  idObject.attributeList,
  wallet,
  META.identityIndex,
  CRED_INDEX,
);
console.log('commitment input values keys:', Object.keys(commitmentInput.values).join(','));

const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 },
);
const blockHash = (await client.getConsensusStatus()).lastFinalizedBlock;
const globalContext = await client.getCryptographicParameters(blockHash);

const presentation = getVerifiablePresentation({ request, globalContext, commitmentInputs: [commitmentInput] });
const presentationJson = typeof presentation === 'string' ? presentation : JSON.stringify(presentation);
console.log('presentation built, bytes:', presentationJson.length);

// --- 2. Verify with the official verifier --------------------------------
const verifyRes = await fetch(`${VERIFIER}/v0/verify`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: presentationJson,
});
const verifyText = await verifyRes.text();
console.log('verifier /v0/verify status:', verifyRes.status, verifyText.slice(0, 300));
if (!verifyRes.ok) {
  console.log('STOP: verifier rejected the presentation; not calling distribute.');
  process.exit(2);
}

// --- 3. Distribute ---------------------------------------------------------
const distRes = await fetch(`${BACKEND}/token-distribution/distribute`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ userAccount: ACCOUNT, tokenId: TOKEN_ID }),
});
const distJson = await distRes.json().catch(() => ({}));
console.log('distribute status:', distRes.status, JSON.stringify(distJson).slice(0, 300));
const processId = distJson.processId;
if (!processId) { console.log('STOP: no processId returned'); process.exit(3); }

let final = null;
for (let i = 0; i < 36; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const s = await jget(`${BACKEND}/token-distribution/status/${processId}`);
  console.log(`poll ${i + 1}:`, JSON.stringify(s.json).slice(0, 300));
  if (s.json?.status === 'completed' || s.json?.status === 'failed') { final = s.json; break; }
}
console.log('final process state:', JSON.stringify(final).slice(0, 500));

console.log('allowlist status after:', JSON.stringify(await jget(`${BACKEND}/token-distribution/allowlist/${ACCOUNT}/${TOKEN_ID}`)));
console.log('backend balance after:', JSON.stringify(await jget(`${BACKEND}/token-distribution/balance/${TOKEN_ID}/${ACCOUNT}`)));

const info = await client.getAccountInfo(AccountAddress.fromBase58(ACCOUNT));
const held = (info.accountTokens ?? []).find((t) => (t.id ?? t.tokenId)?.toString() === TOKEN_ID);
console.log('on-chain EUDemo balance (smallest units):', held ? held.state.balance.value.toString() : '0');

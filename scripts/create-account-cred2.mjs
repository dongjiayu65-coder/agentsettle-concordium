// Create the ROGUE (unregistered) account: credential 1 under the same identity (IP 0,
// identity 0), deployed as its own account. Same NoSeed flow as
// create-account-noseed.mjs (which created credential 0 = the buyer).
import {
  ConcordiumHdWallet,
  createCredentialPayloadNoSeed,
  signCredentialTransaction,
  serializeCredentialDeploymentPayload,
  getAccountAddress,
  TransactionExpiry,
  AttributesKeys,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const META = JSON.parse(readFileSync(`${HIDDEN}/wallet-meta.json`, 'utf8'));
const phrase = readFileSync(META.phraseFile, 'utf8')
  .split('\n')
  .filter((l) => l && !l.startsWith('#'))
  .join(' ')
  .trim();
const idObjectFile = JSON.parse(readFileSync(`${HIDDEN}/identity-object.json`, 'utf8'));
const idObject = idObjectFile.value ?? idObjectFile;

const wallet = ConcordiumHdWallet.fromSeedPhrase(phrase, 'Testnet');
const IP = 0, IDX = 0, CRED = 2;

const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 },
);
const blockHash = (await client.getConsensusStatus()).lastFinalizedBlock;
const globalContext = await client.getCryptographicParameters(blockHash);
let ipInfo;
for await (const ip of client.getIdentityProviders(blockHash)) if (ip.ipIdentity === 0) ipInfo = ip;
const arsInfos = {};
for await (const ar of client.getAnonymityRevokers(blockHash)) arsInfos[ar.arIdentity] = ar;

const publicKey = wallet.getAccountPublicKey(IP, IDX, CRED).toString('hex');
const credentialPublicKeys = { keys: { 0: { schemeId: 'Ed25519', verifyKey: publicKey } }, threshold: 1 };
const CLASSIC_ATTRS = [
  'firstName', 'lastName', 'sex', 'dob', 'countryOfResidence', 'nationality',
  'idDocType', 'idDocNo', 'idDocIssuer', 'idDocIssuedAt', 'idDocExpiresAt',
  'nationalIdNo', 'taxIdNo',
];
const attributeRandomness = {};
for (const k of CLASSIC_ATTRS) {
  attributeRandomness[k] = wallet
    .getAttributeCommitmentRandomness(IP, IDX, CRED, AttributesKeys[k])
    .toString('hex');
}

const expiry = TransactionExpiry.fromDate(new Date(Date.now() + 3600_000));
const payload = createCredentialPayloadNoSeed(
  {
    ipInfo,
    globalContext,
    arsInfos,
    idObject,
    revealedAttributes: [],
    credNumber: CRED,
    idCredSec: wallet.getIdCredSec(IP, IDX).toString('hex'),
    prfKey: wallet.getPrfKey(IP, IDX).toString('hex'),
    sigRetrievelRandomness: wallet.getSignatureBlindingRandomness(IP, IDX).toString('hex'),
    credentialPublicKeys,
    attributeRandomness,
  },
  expiry,
);
const address = getAccountAddress(payload.unsignedCdi.credId);
console.log('rogue account address:', address.toString());

const signingKey = wallet.getAccountSigningKey(IP, IDX, CRED).toString('hex');
const signature = await signCredentialTransaction(payload, signingKey);
const raw = serializeCredentialDeploymentPayload([signature], payload);
const txHash = await client.sendCredentialDeploymentTransaction(raw, expiry);
console.log('deployment tx hash:', txHash.toString());

writeFileSync(`${HIDDEN}/credential-randomness-cred2.json`, JSON.stringify(payload.randomness, null, 2) + '\n', { mode: 0o600 });
chmodSync(`${HIDDEN}/credential-randomness-cred2.json`, 0o600);

const result = await client.waitForTransactionFinalization(txHash, 120_000).catch((e) => {
  console.log('finalization wait:', e.message);
  return null;
});
console.log('finalization outcome:', result ? result.outcome : 'pending');
const info = await client.getAccountInfo(address).catch(() => null);
console.log('rogue balance:', info ? info.accountAmount.toString() : 'not visible yet');

writeFileSync(
  new URL('./out/account-creation-cred2.json', import.meta.url),
  JSON.stringify({ role: 'rogue-unregistered', credNumber: CRED, accountAddress: address.toString(), credId: payload.unsignedCdi.credId, txHash: txHash.toString(), finalized: Boolean(result) }, null, 2) + '\n',
);
console.log('wrote scripts/out/account-creation-cred2.json');

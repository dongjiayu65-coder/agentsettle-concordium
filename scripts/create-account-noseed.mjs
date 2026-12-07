// Debug/alternate path: build credential 0 via createCredentialPayloadNoSeed
// with explicitly derived keys (docs path), then sign + deploy + wait.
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
// The service returns the identity object versioned ({v, value}); the SDK's
// IdentityObjectV1 type is the inner value, so unwrap it here.
const idObjectFile = JSON.parse(readFileSync(`${HIDDEN}/identity-object.json`, 'utf8'));
const idObject = idObjectFile.value ?? idObjectFile;

const wallet = ConcordiumHdWallet.fromSeedPhrase(phrase, 'Testnet');
const IP = 0, IDX = 0, CRED = 0;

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
// NOTE: only the classic personal attribute keys. The SDK enum also lists
// newer company attributes (lei, legalName, ...) that the bundled Rust
// bindings' AttributeTag parser rejects with a panic, so they are excluded.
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
console.log('payload built, credId:', payload.unsignedCdi.credId);

const address = getAccountAddress(payload.unsignedCdi.credId);
console.log('account address:', address.toString());

const signingKey = wallet.getAccountSigningKey(IP, IDX, CRED).toString('hex');
const signature = await signCredentialTransaction(payload, signingKey);
const raw = serializeCredentialDeploymentPayload([signature], payload);
const txHash = await client.sendCredentialDeploymentTransaction(raw, expiry);
console.log('deployment tx hash:', txHash.toString());

writeFileSync(`${HIDDEN}/credential-randomness.json`, JSON.stringify(payload.randomness, null, 2) + '\n', { mode: 0o600 });
chmodSync(`${HIDDEN}/credential-randomness.json`, 0o600);

const result = await client.waitForTransactionFinalization(txHash, 120_000).catch((e) => {
  console.log('finalization wait:', e.message);
  return null;
});
console.log('finalization outcome:', result ? result.outcome : 'pending');
const info = await client.getAccountInfo(address).catch(() => null);
console.log('account balance:', info ? info.accountAmount.toString() + ' microCCD' : 'not visible yet');

writeFileSync(
  new URL('./out/account-creation.json', import.meta.url),
  JSON.stringify({ accountAddress: address.toString(), credId: payload.unsignedCdi.credId, txHash: txHash.toString(), finalized: Boolean(result), balanceMicroCCD: info ? info.accountAmount.toString() : null }, null, 2) + '\n',
);
console.log('wrote scripts/out/account-creation.json');

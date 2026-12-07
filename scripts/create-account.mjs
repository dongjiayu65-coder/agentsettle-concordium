// Deploy credential 0 for the issued testnet identity -> creates the initial account.
// Inputs: seed phrase file + identity-object.json (both in hidden_files, 600).
// Outputs: scripts/out/account-creation.json (address, tx hash) and
//          hidden_files/credential-randomness.json (600; needed for future proofs).
import {
  ConcordiumHdWallet,
  createCredentialPayload,
  signCredentialTransaction,
  serializeCredentialDeploymentPayload,
  getAccountAddress,
  TransactionExpiry,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { mnemonicToSeedSync } from '@scure/bip39';
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const META = JSON.parse(readFileSync(`${HIDDEN}/wallet-meta.json`, 'utf8'));
const phrase = readFileSync(META.phraseFile, 'utf8')
  .split('\n')
  .filter((l) => l && !l.startsWith('#'))
  .join(' ')
  .trim();
const idObject = JSON.parse(readFileSync(`${HIDDEN}/identity-object.json`, 'utf8'));

const seedAsHex = Buffer.from(mnemonicToSeedSync(phrase)).toString('hex');
const wallet = ConcordiumHdWallet.fromSeedPhrase(phrase, 'Testnet');

const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com',
  20000,
  credentials.createSsl(),
  { timeout: 20000 },
);
const blockHash = (await client.getConsensusStatus()).lastFinalizedBlock;
const globalContext = await client.getCryptographicParameters(blockHash);
let ipInfo;
for await (const ip of client.getIdentityProviders(blockHash)) {
  if (ip.ipIdentity === 0) ipInfo = ip;
}
const arsInfos = {};
for await (const ar of client.getAnonymityRevokers(blockHash)) {
  arsInfos[ar.arIdentity] = ar;
}

const expiry = TransactionExpiry.fromDate(new Date(Date.now() + 3600_000));
const payload = createCredentialPayload(
  {
    seedAsHex,
    net: 'Testnet',
    identityIndex: 0,
    ipInfo,
    globalContext,
    arsInfos,
    idObject,
    revealedAttributes: [],
    credNumber: 0,
  },
  expiry,
);

const credId = payload.unsignedCdi.credId;
const address = getAccountAddress(credId);
console.log('credential id:', credId);
console.log('account address:', address.toString());

// If the account already exists (re-run), stop before resubmitting.
try {
  const info = await client.getAccountInfo(address);
  console.log('account already exists on chain, balance:', info.accountAmount.toString());
  process.exit(0);
} catch {
  console.log('account not on chain yet, deploying credential...');
}

const signingKey = wallet.getAccountSigningKey(0, 0, 0).toString('hex');
const signature = await signCredentialTransaction(payload, signingKey);
const raw = serializeCredentialDeploymentPayload([signature], payload);
const txHash = await client.sendCredentialDeploymentTransaction(raw, expiry);
console.log('deployment tx hash:', txHash.toString());

writeFileSync(
  `${HIDDEN}/credential-randomness.json`,
  JSON.stringify(payload.randomness, null, 2) + '\n',
  { mode: 0o600 },
);
chmodSync(`${HIDDEN}/credential-randomness.json`, 0o600);

const result = await client.waitForTransactionFinalization(txHash, 120_000).catch((e) => {
  console.log('finalization wait:', e.message);
  return null;
});
console.log('finalization:', result ? result.outcome : 'pending');

const info = await client.getAccountInfo(address).catch(() => null);
console.log('account info:', info ? `balance ${info.accountAmount.toString()} microCCD` : 'not visible yet');

writeFileSync(
  new URL('./out/account-creation.json', import.meta.url),
  JSON.stringify(
    {
      accountAddress: address.toString(),
      credId,
      txHash: txHash.toString(),
      finalized: Boolean(result),
      balanceMicroCCD: info ? info.accountAmount.toString() : null,
    },
    null,
    2,
  ) + '\n',
);
console.log('wrote scripts/out/account-creation.json');

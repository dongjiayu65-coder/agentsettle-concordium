// Build the V1 identity object request for our testnet seed (IP 0, identity 0).
// The request JSON is public data (it is designed to be sent to the identity
// provider inside the OAuth-style `state` parameter); it contains no secrets.
// Output: scripts/out/identity-request.json  { state, idObjectRequest }
import { createIdentityRequest } from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { mnemonicToSeedSync } from '@scure/bip39';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const META = JSON.parse(
  readFileSync(
    '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files/wallet-meta.json',
    'utf8',
  ),
);
const phrase = readFileSync(META.phraseFile, 'utf8')
  .split('\n')
  .filter((l) => l && !l.startsWith('#'))
  .join(' ')
  .trim();

const seed = Buffer.from(mnemonicToSeedSync(phrase)).toString('hex');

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
if (!ipInfo) throw new Error('IP 0 not found on chain');

const arsInfos = {};
for await (const ar of client.getAnonymityRevokers(blockHash)) {
  arsInfos[ar.arIdentity] = ar;
}
const arThreshold = 2;
console.log('ARs on chain:', Object.keys(arsInfos).join(','), 'threshold:', arThreshold);

const idObjectRequest = createIdentityRequest({
  seed,
  net: 'Testnet',
  identityIndex: 0,
  ipInfo,
  globalContext,
  arsInfos,
  arThreshold,
});

mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
const out = {
  state: JSON.stringify({ idObjectRequest }),
  idObjectRequest,
};
writeFileSync(new URL('./out/identity-request.json', import.meta.url), JSON.stringify(out, null, 2));
console.log('identity request written to scripts/out/identity-request.json');
console.log('request version:', idObjectRequest.v, 'keys:', Object.keys(idObjectRequest.value ?? idObjectRequest));

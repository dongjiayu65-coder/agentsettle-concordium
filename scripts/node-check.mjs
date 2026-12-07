// Read-only testnet node check via the SDK gRPC client:
// fetch cryptographic parameters + identity providers, then derive the
// credential ID (== initial account address) for our seed's credential 0.
import { ConcordiumHdWallet, AccountAddress } from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { readFileSync } from 'node:fs';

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

const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com',
  20000,
  credentials.createSsl(),
  { timeout: 15000 },
);

const blockHash = await client.getConsensusStatus().then((ci) => ci.lastFinalizedBlock);
console.log('last finalized block:', blockHash);
const cryptoParams = await client.getCryptographicParameters(blockHash);
const ipIds = [];
for await (const ip of client.getIdentityProviders(blockHash)) ipIds.push(ip.ipIdentity);
console.log('identity providers on chain:', ipIds.join(','));

const wallet = ConcordiumHdWallet.fromSeedPhrase(phrase, 'Testnet');
const credId = wallet.getCredentialId(0, 0, 0, cryptoParams);
const address = AccountAddress.toBase58(AccountAddress.fromBuffer(credId));
console.log('credential ID / initial account address:', address);

// Phase-2 check: is the local key material (seed phrase in hidden_files)
// sufficient to sign BOTH CCD transfers and PLT (tokenUpdate) transfers for
// the on-chain buyer account? Derives keys in memory only — nothing secret is
// printed; only public keys, addresses and signature well-formedness.
import {
  ConcordiumHdWallet,
  buildBasicAccountSigner,
  AccountAddress,
  Transaction,
  CcdAmount,
  TokenId,
  TokenAmount,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { readFileSync } from 'node:fs';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const META = JSON.parse(readFileSync(`${HIDDEN}/wallet-meta.json`, 'utf8'));
const phrase = readFileSync(META.phraseFile, 'utf8')
  .split('\n')
  .filter((l) => l && !l.startsWith('#'))
  .join(' ')
  .trim();

const wallet = ConcordiumHdWallet.fromSeedPhrase(phrase, 'Testnet');
const IP = META.identityProviderIndex, IDX = META.identityIndex, CRED = META.credentialCounter;

const derivedPub = wallet.getAccountPublicKey(IP, IDX, CRED).toString('hex');
console.log('public key matches wallet-meta:', derivedPub === META.accountPublicKeyCredential0);

const signingKey = wallet.getAccountSigningKey(IP, IDX, CRED).toString('hex');
const signer = buildBasicAccountSigner(signingKey);
const address = AccountAddress.fromBase58(META.accountAddress);

const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 },
);
const info = await client.getAccountInfo(address);
console.log('on-chain balance (CCD):', info.accountAmount.toString(), '=', info.accountAmount.microCcdAmount.toString(), 'microCCD');
console.log('on-chain nonce:', info.accountNonce.toString());
const credKeys = info.accountCredentials[0].value.contents.credentialPublicKeys;
console.log(
  'on-chain credential 0 key matches derived:',
  credKeys.keys[0].verifyKey === derivedPub,
);

// Offline sign tests, using the exact builder calls the @x402/concordium
// client scheme uses (Transaction.transfer / Transaction.tokenUpdate with
// CBOR-encoded operations).
const { Cbor, CborAccountAddress, TokenOperationType } = await import('@concordium/web-sdk');
const meta1 = {
  sender: address,
  nonce: info.accountNonce,
  expiry: (await import('@concordium/web-sdk')).TransactionExpiry.fromEpochSeconds(4102444800),
};
try {
  const ccdTx = Transaction.transfer({
    toAddress: address,
    amount: CcdAmount.fromMicroCcd(1n),
  }).addMetadata(meta1).build();
  const signedCcd = await Transaction.sign(ccdTx, signer);
  const json = Transaction.toJSON(signedCcd);
  // No sponsor here, so toJSON yields the V0 shape with a singular
  // `signature` map; the x402 scheme adds the sponsor -> V1 `signatures`.
  console.log('CCD transfer sign test: OK, signature present:', Boolean(json.signature ?? json.signatures));
} catch (e) {
  console.log('CCD transfer sign test: FAILED', e.message);
}

try {
  const ops = [
    {
      [TokenOperationType.Transfer]: {
        amount: TokenAmount.create(1n, 6),
        recipient: CborAccountAddress.fromAccountAddress(address),
        memo: undefined,
      },
    },
  ];
  const pltTx = Transaction.tokenUpdate({
    tokenId: TokenId.fromString('EUDemo'),
    operations: Cbor.encode(ops),
  }).addMetadata(meta1).build();
  const signedPlt = await Transaction.sign(pltTx, signer);
  const json = Transaction.toJSON(signedPlt);
  console.log('PLT (EUDemo) transfer sign test: OK, signature present:', Boolean(json.signature ?? json.signatures));
} catch (e) {
  console.log('PLT (EUDemo) transfer sign test: FAILED', e.message);
}

// Token balances currently held by the account (from account info).
const held = info.accountTokens ?? [];
console.log('account token balances:', held.length
  ? held.map((t) => `${t.id?.toString?.() ?? t.tokenId?.toString?.() ?? '?'}: ${t.balance?.toString?.() ?? JSON.stringify(t)}`).join('; ')
  : '(none)');

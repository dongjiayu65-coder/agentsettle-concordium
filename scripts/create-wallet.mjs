// Create the Concordium testnet wallet seed (24-word BIP39 mnemonic).
// The phrase is written ONLY to the 600-perm file below; it is never printed.
// Non-secret derivation metadata is written to wallet-meta.json for the report.
import { generateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { ConcordiumHdWallet } from '@concordium/web-sdk';
import { writeFileSync, chmodSync } from 'node:fs';

const PHRASE_FILE =
  '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files/wallet-recovery-phrase.txt';
const META_FILE =
  '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files/wallet-meta.json';

const mnemonic = generateMnemonic(wordlist, 256); // 24 words
if (mnemonic.split(' ').length !== 24) throw new Error('mnemonic is not 24 words');

// Sanity: the SDK must accept the phrase for the Testnet derivation scheme.
const wallet = ConcordiumHdWallet.fromSeedPhrase(mnemonic, 'Testnet');
const accountPubKey = wallet.getAccountPublicKey(0, 0, 0).toString('hex');

writeFileSync(
  PHRASE_FILE,
  [
    '# Concordium testnet wallet recovery phrase (AgentSettle-Concordium)',
    '# Created 2026-12-07 by Muse per Dong\'s instruction: wallet built by Muse,',
    '# phrase stored in this local 600-perm file; Dong to copy into Proton later.',
    '# Network: Testnet. Identity provider index: 0 (Concordium testnet IP).',
    '# Identity index: 0. DO NOT share, commit, or paste this phrase anywhere.',
    mnemonic,
    '',
  ].join('\n'),
  { mode: 0o600 },
);
chmodSync(PHRASE_FILE, 0o600);

const meta = {
  network: 'Testnet',
  identityProviderIndex: 0,
  identityIndex: 0,
  credentialCounter: 0,
  accountPublicKeyCredential0: accountPubKey,
  phraseFile: PHRASE_FILE,
  createdAt: new Date().toISOString(),
};
writeFileSync(META_FILE, JSON.stringify(meta, null, 2) + '\n', { mode: 0o600 });
chmodSync(META_FILE, 0o600);

console.log('phrase file written (contents not shown):', PHRASE_FILE);
console.log('word count: 24; account public key (cred 0):', accountPubKey);

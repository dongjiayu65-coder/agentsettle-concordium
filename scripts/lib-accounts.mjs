// Account resolution for the project identity (IP 0, identity 0): each
// credential number maps to one on-chain account. Signing keys are derived
// in memory from the HD wallet seed in hidden_files; nothing secret is
// returned or logged.
import { readFileSync, existsSync } from 'node:fs';
import { ConcordiumHdWallet, buildBasicAccountSigner } from '@concordium/web-sdk';

const HIDDEN = '/home/hatch/workspace/goals/concordium-trusted-agents-hackathon/hidden_files';
const OUT = new URL('./out/', import.meta.url);

const META = JSON.parse(readFileSync(`${HIDDEN}/wallet-meta.json`, 'utf8'));

function addressForCred(cred) {
  if (cred === META.credentialCounter) return META.accountAddress;
  const f = new URL(`account-creation-cred${cred}.json`, OUT);
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')).accountAddress;
  throw new Error(`no local account record for credential ${cred}`);
}

export function loadWallet() {
  const phrase = readFileSync(META.phraseFile, 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .join(' ')
    .trim();
  return ConcordiumHdWallet.fromSeedPhrase(phrase, 'Testnet');
}

export function accountByCred(cred) {
  const wallet = loadWallet();
  const signingKey = wallet
    .getAccountSigningKey(META.identityProviderIndex, META.identityIndex, cred)
    .toString('hex');
  return { cred, address: addressForCred(cred), signer: buildBasicAccountSigner(signingKey) };
}

export function credForAddress(address) {
  for (const cred of [0, 1, 2, 3]) {
    try {
      if (addressForCred(cred) === address) return cred;
    } catch { /* no record for this cred */ }
  }
  throw new Error(`no local credential record for account ${address}`);
}

export function accountByAddress(address) {
  return accountByCred(credForAddress(address));
}

export const BUYER = () => accountByCred(0);
export const SELLER = () => accountByCred(1);

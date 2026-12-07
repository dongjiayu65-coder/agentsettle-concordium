// Read-only: print account info for the created testnet account.
import { AccountAddress } from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';

const ADDRESS = AccountAddress.fromBase58('4qAqMRZYDDgNFuctczXicn4Uq3uVUUMSJT4BZu2uBXVe4FHFHM');
const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 },
);
const info = await client.getAccountInfo(ADDRESS);
console.log('address:', ADDRESS.toString());
console.log('balance:', info.accountAmount.toString(), 'microCCD =', Number(info.accountAmount) / 1e6, 'CCD');
console.log('nonce:', info.accountNonce.toString());
console.log('credentials:', Object.keys(info.accountCredentials).join(','));

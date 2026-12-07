// Probe the testnet CIS-8004 registry <12802,0> (and CIS-8 <12801,0>):
// instance info (contract name, owner, module ref) and a trial agentOf(0)
// invoke to validate the wire format from the CIS-8004 spec.
import { ContractAddress, Parameter } from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';

const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com', 20000, credentials.createSsl(), { timeout: 20000 },
);

for (const [label, idx] of [['CIS-8004', 12802n], ['CIS-8', 12801n]]) {
  const addr = ContractAddress.create(idx, 0n);
  const info = await client.getInstanceInfo(addr);
  console.log(label, JSON.stringify({
    name: info.name?.value ?? info.name,
    owner: info.owner?.address,
    sourceModule: info.sourceModule?.toString(),
    amount: info.amount?.toString(),
  }));
  if (label === 'CIS-8004') {
    // AgentTokenId wire form: 1 byte length (8) + u64 LE token id.
    const param = Buffer.alloc(9);
    param[0] = 8;
    param.writeBigUInt64LE(0n, 1);
    try {
      const res = await client.invokeContract({
        contract: addr,
        method: `${info.name.value}.agentOf`,
        parameter: Parameter.fromHexString(param.toString('hex')),
      });
      console.log('agentOf(0):', res.tag, res.returnValue ? Buffer.from(res.returnValue).toString('hex').slice(0, 200) : '');
    } catch (e) {
      console.log('agentOf(0) invoke failed:', e.message);
    }
  }
}

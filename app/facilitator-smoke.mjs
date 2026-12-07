// Live-facilitator smoke test: GET /supported against the official testnet
// facilitator, using the API key from the env file (key value never printed).
// Run: FACILITATOR_MODE=live node app/facilitator-smoke.mjs
import { createFacilitatorClient } from './facilitator.mjs';

const client = createFacilitatorClient('live');
const res = await client.supported();
console.log('HTTP', res.status);
console.log(JSON.stringify(res.json, null, 2));

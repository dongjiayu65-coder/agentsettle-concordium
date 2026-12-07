// Standalone seller process (config comes from env). Used by demo-loop.mjs
// to run a second seller with a different payTo for the allowlist scenario.
import { startSeller } from './seller.mjs';
import { CONFIG } from './config.mjs';

await startSeller(CONFIG.sellerPort);
console.log(`seller on :${CONFIG.sellerPort} payTo=${CONFIG.sellerAddress}`);

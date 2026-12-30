import 'dotenv/config';
import { closePool } from '../src/db/client.js';
import { reconcileMedia, mediaUsage } from '../src/services/mediaStorage.js';

try {
  if (process.argv.includes('--reconcile') && !await reconcileMedia(true)) {
    console.error('Inventory skipped. Check media mode, active scans and recent pending uploads.');
    process.exitCode = 1;
  }
  console.log(await mediaUsage());
} finally {
  await closePool();
}

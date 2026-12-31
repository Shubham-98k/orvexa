import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { closePool, withTransaction } from '../db/client.js';
import { writeCommunity } from './writeCommunity.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const passwordFile = new URL('../../.env.seed.local', import.meta.url);
const localUrl = /^postgres(?:ql)?:\/\/dev:dev@(?:localhost|127\.0\.0\.1):5432\/orvexa_dev(?:\?sslmode=disable)?$/;

export function assertLocalEnvironment(env) {
  if (env.NODE_ENV !== 'development' || env.APP_ENV !== 'development' || env.RENDER ||
      !localUrl.test(env.DATABASE_URL) || !localUrl.test(env.DIRECT_URL)) {
    throw new Error('Local seed refused. Check both development flags and both Docker URLs in backend/.env against .env.example.');
  }
}

function dockerCluster() {
  const id = execFileSync('docker', [
    'compose', '-f', 'docker-compose.yml', 'exec', '-T', 'db', 'psql', '-XAt',
    '-U', 'dev', '-d', 'orvexa_dev', '-c', 'SELECT system_identifier FROM pg_control_system()',
  ], { cwd: root, encoding: 'utf8', timeout: 15000 }).trim();
  if (!/^\d+$/.test(id)) throw new Error('Unable to verify the local Compose cluster.');
  return id;
}

function localPassword(dryRun) {
  if (process.env.DEMO_ACCOUNT_PASSWORD) return process.env.DEMO_ACCOUNT_PASSWORD;
  if (dryRun) return randomBytes(18).toString('base64url');
  try {
    writeFileSync(passwordFile, randomBytes(18).toString('base64url') + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  return readFileSync(passwordFile, 'utf8').trim();
}

class Preview extends Error {
  constructor(summary) {
    super('Roll back preview');
    this.summary = summary;
  }
}

export async function seedDatabase({ dryRun = false } = {}) {
  assertLocalEnvironment(process.env);
  const cluster = dockerCluster();
  try {
    return await withTransaction(async client => {
      const { rows: [db] } = await client.query(
        'SELECT system_identifier::text AS cluster, current_database() AS name, current_user AS role FROM pg_control_system()'
      );
      if (db.cluster !== cluster || db.name !== 'orvexa_dev' || db.role !== 'dev') {
        throw new Error('Local seed refused. PostgreSQL does not match the Compose db service.');
      }
      await client.query("SET LOCAL search_path TO public");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('orvexa-demo-seed'))");
      const { rowCount } = await client.query(
        "SELECT version FROM schema_migrations WHERE version IN ('20261230164411','20261230164641')"
      );
      if (rowCount !== 2) throw new Error('From the repository root run docker compose run --rm migrate up first.');
      const summary = await writeCommunity(client, () => localPassword(dryRun));
      if (dryRun) throw new Preview(summary);
      return summary;
    });
  } catch (error) {
    if (error instanceof Preview) return error.summary;
    throw error;
  }
}

async function main() {
  const flags = process.argv.slice(2);
  if (flags.some(flag => flag !== '--dry-run')) throw new Error('Only --dry-run is supported.');
  const dryRun = flags.includes('--dry-run');
  const { added, accounts } = await seedDatabase({ dryRun });
  console.log(dryRun ? 'Local preview rolled back. Would add:' : 'Local seed committed. Added:', added);
  console.table(accounts);
  if (added.users && !dryRun) {
    console.log('New accounts use ' + (process.env.DEMO_ACCOUNT_PASSWORD
      ? 'DEMO_ACCOUNT_PASSWORD from your environment.' : 'the password saved in backend/.env.seed.local.'));
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => {
    console.error('[Local seed]', error.message);
    process.exitCode = 1;
  }).finally(closePool);
}

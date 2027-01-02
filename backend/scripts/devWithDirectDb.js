import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = fileURLToPath(new URL('../', import.meta.url));
let config;
try {
  config = dotenv.parse(readFileSync(new URL('../.env', import.meta.url)));
} catch {
  console.error('Could not read backend/.env. Copy backend/.env.example to backend/.env and configure local development first.');
  process.exit(1);
}
let direct;
try {
  direct = new URL(config.DIRECT_URL);
} catch {
  console.error('Set a valid DIRECT_URL in backend/.env for your development branch.');
  process.exit(1);
}
if (!['postgres:', 'postgresql:'].includes(direct.protocol)) {
  console.error('DIRECT_URL must be a PostgreSQL connection URL.');
  process.exit(1);
}

// Keep the configured DATABASE_URL in .env unchanged.
const child = spawn(process.execPath, [
  fileURLToPath(new URL('../node_modules/nodemon/bin/nodemon.js', import.meta.url)),
  'index.js',
], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: config.DIRECT_URL, DIRECT_URL: config.DIRECT_URL, SEED_DEMO_DATA: 'false' },
  stdio: 'inherit',
});
child.on('error', () => {
  console.error('Could not start nodemon. Install backend dependencies first.');
  process.exitCode = 1;
});
child.on('exit', (code) => { process.exitCode = code ?? 0; });

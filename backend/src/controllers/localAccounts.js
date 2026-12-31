import { readFile } from 'node:fs/promises';
import { query } from '../db/client.js';
import { assertLocalEnvironment } from '../seeds/seedSql.js';
import { demoUserIds, originalNames } from '../seeds/writeCommunity.js';
import { login } from './authController.js';

export function loopbackOnly(req, res, next) {
  try {
    assertLocalEnvironment(process.env);
  } catch {
    return res.sendStatus(404);
  }
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  if (!local || !['localhost', '127.0.0.1'].includes(req.hostname) ||
      !['http://localhost:5173', 'http://127.0.0.1:5173'].includes(req.get('origin'))) {
    return res.sendStatus(404);
  }
  res.set('Cache-Control', 'no-store');
  return next();
}

// Earlier seeds used random UUIDs. Match both original identifiers and still verify the password.
const fixture = `(u.id = ANY($1::uuid[]) OR
  (u.username = ANY($2::text[]) AND u.email = u.username || '@orvexa.io'))`;

export async function localAccounts(req, res) {
  const { rows } = await query(`SELECT u.id, u.username, u.account_status AS status, u.username = ANY($2::text[]) AS original, u.display_name AS name, u.platform_role AS role,
      ARRAY(SELECT c.name || ' · ' || m.role FROM circle_memberships m JOIN circles c ON c.id = m.circle_id
        WHERE m.user_id = u.id AND m.status = 'active' AND m.role <> 'member' AND c.status = 'active'
        ORDER BY c.name) AS circles
    FROM users u WHERE ${fixture} AND (u.account_status = 'active' OR u.username = ANY($2::text[]))
    ORDER BY original DESC, u.platform_role DESC, u.display_name`, [demoUserIds, originalNames]);
  res.json({ accounts: rows });
}

export async function localLogin(req, res, next) {
  const id = req.body?.id;
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) return res.sendStatus(404);
  const { rows: [account] } = await query(
    `SELECT u.username FROM users u WHERE ${fixture} AND u.id::text = $3 AND u.account_status = 'active'`,
    [demoUserIds, originalNames, id]);
  if (!account) return res.sendStatus(404);
  const password = process.env.DEMO_ACCOUNT_PASSWORD || (demoUserIds.includes(id)
    ? await readFile(new URL('../../.env.seed.local', import.meta.url), 'utf8').then(s => s.trim()).catch(() => '')
    : 'orvexa123');
  if (!password) return res.status(409).json({ error: 'Local seed password unavailable. Sign in manually.' });
  // Reuse normal password verification and session creation, bound to the selected fixture ID.
  return login({ body: { emailOrUsername: account.username, password } }, res, next, id);
}

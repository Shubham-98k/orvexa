import * as oidc from 'openid-client';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { query } from '../db/client.js';
import { origins } from '../config/cors.js';
import { secret, cookieOptions, cookieName } from '../config/security.js';
import { authenticate, issueSession } from '../middleware/auth.js';

const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_REDIRECT_URI: redirect } = process.env;
const flowCookie = cookieName + '_google';
const home = origins[0];
const enabled = Boolean(home && clientId && clientSecret && redirect);
let provider;
async function google() {
  provider ??= await oidc.discovery(new URL('https://accounts.google.com'), clientId, clientSecret, undefined, {
    execute: [oidc.enableNonRepudiationChecks],
  });
  return provider;
}

export function googleStatus(req,res) {
  res.json({ enabled });
}

export async function startGoogle(req,res) {
  if (!enabled) return res.sendStatus(404);
  try {
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const url = oidc.buildAuthorizationUrl(await google(), {
      redirect_uri: redirect, scope: 'openid email profile', state, nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256', prompt: 'select_account',
    });
    const flow = jwt.sign({ verifier, state, nonce, link: req.sessionId || null }, secret,
      { audience: 'google-flow', expiresIn: '10m' });
    res.cookie(flowCookie, flow, { ...cookieOptions, maxAge: 600000 });
    res.set('Cache-Control','no-store').json({ url: url.href });
  } catch {
    res.status(503).json({ error: 'Google sign-in is temporarily unavailable.' });
  }
}

export async function googleAccount({ sub, email, email_verified, name }, session) {
  if (!sub || !email || email_verified !== true) return null;
  const address = email.toLowerCase();
  if (session) {
    const linked = await query(
      'UPDATE users SET google_subject=$1 WHERE id=$2 AND lower(email)=$3 AND google_subject IS NULL RETURNING id',
      [sub, session.user.id, address]);
    return linked.rows[0];
  }
  const existing = await query('SELECT id, account_status FROM users WHERE google_subject=$1', [sub]);
  if (existing.rowCount) return existing.rows[0];
  // Never infer ownership of an existing password account from matching email alone.
  const username = 'member_' + randomBytes(8).toString('hex');
  const created = await query(
    `INSERT INTO users (username,email,password_hash,display_name,google_subject,email_verified_at)
     SELECT $1,$2::text,'!google-only',$3,$4,now()
     WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email)=$2)
     ON CONFLICT DO NOTHING RETURNING id`,
    [username,address,(name || username).slice(0,100),sub]);
  return created.rows[0] ? { ...created.rows[0], isNewUser: true } : null;
}

export async function finishGoogle(req,res) {
  if (!enabled) return res.sendStatus(404);
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  res.clearCookie(flowCookie, cookieOptions);
  let target = '/login';
  try {
    const flow = jwt.verify(req.cookies[flowCookie], secret, { audience:'google-flow', algorithms:['HS256'] });
    if (flow.link) target = '/settings';
    const callback = new URL(redirect);
    callback.search = new URL(req.originalUrl, home).search;
    const tokens = await oidc.authorizationCodeGrant(await google(), callback, {
      pkceCodeVerifier: flow.verifier, expectedState: flow.state, expectedNonce: flow.nonce, idTokenExpected: true,
    });
    const session = flow.link ? await authenticate(req) : null;
    if (flow.link && session?.jti !== flow.link) throw new Error();
    const account = await googleAccount(tokens.claims(), session);
    if (!account || ['banned','suspended','deactivated'].includes(account.account_status)) throw new Error();
    if (!session) await issueSession(res, account.id);
    const destination = session
      ? '/settings?google=linked'
      : account.isNewUser
        ? '/signup?step=interests'
        : '/app';
    return res.redirect(home + destination);
  } catch {
    return res.redirect(home + target + '?google=failed');
  }
}

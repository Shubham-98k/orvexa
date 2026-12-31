import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { query } from '../db/client.js';
import { findUserById } from '../repositories/userRepo.js';
import { secret, cookieOptions, cookieName } from '../config/security.js';

export async function issueSession(res, id) {
  const jti = randomUUID();
  const token = jwt.sign({ id, jti }, secret, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
  const expires = new Date(jwt.decode(token).exp * 1000);
  await query('DELETE FROM auth_sessions WHERE expires_at <= now()');
  await query('INSERT INTO auth_sessions(id,user_id,expires_at) VALUES ($1,$2,$3)', [jti,id,expires]);
  res.cookie(cookieName, token, { ...cookieOptions, expires });
}

export async function authenticate(req) {
  let claims;
  try {
    claims = jwt.verify(req.cookies?.[cookieName], secret, { algorithms: ['HS256'] });
  } catch { return null; }
  const { jti, id, exp } = claims;
  if (!jti || !id || !exp) return null;
  const active = await query('SELECT 1 FROM auth_sessions WHERE id=$1 AND user_id=$2 AND expires_at>now()', [jti,id]);
  if (!active.rowCount) return null;
  const user = await findUserById(id);
  if (!user || ['banned','suspended'].includes(user.accountStatus)) return null;
  return { user, jti, exp };
}

const guard = required => async (req,res,next) => {
  const session = await authenticate(req);
  if (session) {
    req.user = session.user;
    req.sessionId = session.jti;
  } else if (required) {
    return res.status(401).json({error:'Please sign in again.'});
  }
  next();
};
export const requireAuth = guard(true);
export const optionalAuth = guard(false);

export async function revokeSession(req,res) {
  await query('DELETE FROM auth_sessions WHERE id=$1 AND user_id=$2', [req.sessionId, req.user.id]);
  req.app.get('io')?.in('session:' + req.sessionId).disconnectSockets(true);
  res.clearCookie(cookieName, cookieOptions);
  res.json({success:true, message:'Logged out successfully.'});
}

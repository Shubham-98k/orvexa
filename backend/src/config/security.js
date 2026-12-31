import { randomBytes } from 'node:crypto';

const local = process.env.NODE_ENV === 'development' && !process.env.RENDER && !['staging','production'].includes(process.env.APP_ENV);
const configured = process.env.JWT_SECRET;
if (!local && (!configured || configured.trim().length < 32 || configured.startsWith('orvexa_'))) {
  throw new Error('Configure a strong JWT_SECRET before startup');
}
export const secret = configured || randomBytes(32);
export const cookieOptions = { httpOnly: true, secure: !local, sameSite: !local && process.env.COOKIE_CROSS_SITE === 'true' ? 'none' : 'lax', path: '/' };
export const cookieName = local ? 'orvexa_session' : '__Host-orvexa_session';

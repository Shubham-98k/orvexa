import { cookieOptions } from './security.js';
const configuredOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const developmentOrigins =
  cookieOptions.secure
    ? []
    : ['http://localhost:5173', 'http://127.0.0.1:5173'];


export const origins = [...new Set([...configuredOrigins, ...developmentOrigins])];
export const clientCorsOptions = { origin: origins, credentials: true, exposedHeaders: ['Retry-After','X-Guest-Preview-Token'] };

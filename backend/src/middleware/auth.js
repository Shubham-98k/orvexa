import jwt from 'jsonwebtoken';
import { findUserById } from '../repositories/userRepo.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const generateToken = (userId) => {
  const secret = process.env.JWT_SECRET || 'orvexa_jwt_dev_secret_key_8932478';
  return jwt.sign({ id: userId }, secret, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
};

export const requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  let decoded;
  try {
    const secret = process.env.JWT_SECRET || 'orvexa_jwt_dev_secret_key_8932478';
    decoded = jwt.verify(token, secret);
  } catch (error) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in.' });
  }

  if (!decoded || typeof decoded !== 'object' || typeof decoded.id !== 'string' || !uuidPattern.test(decoded.id)) {
    return res.status(401).json({ error: 'User session invalid. Please log in again.' });
  }

  try {
    const user = await findUserById(decoded.id);
    if (!user) {
      return res.status(401).json({ error: 'User session invalid. Please log in again.' });
    }

    if (user.accountStatus === 'banned' || user.accountStatus === 'suspended') {
      return res.status(403).json({ error: 'Account is suspended or banned. Please contact support.' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

export const optionalAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return next();

  let decoded;
  try {
    const secret = process.env.JWT_SECRET || 'orvexa_jwt_dev_secret_key_8932478';
    decoded = jwt.verify(token, secret);
  } catch (error) {
    return next();
  }

  if (!decoded || typeof decoded !== 'object' || typeof decoded.id !== 'string' || !uuidPattern.test(decoded.id)) {
    return next();
  }

  try {
    req.user = await findUserById(decoded.id) ?? undefined;
    return next();
  } catch (error) {
    return next(error);
  }
};

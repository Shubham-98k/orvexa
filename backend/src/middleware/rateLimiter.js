// Fixed windows per user or unauthenticated IP, isolated by limiter instance.
export const createRateLimiter = ({
  windowMs = 60000,
  max = 60,
  message = 'Too many requests, please try again later.',
  endpointName = 'general',
} = {}) => {
  const hits = new Map();

  // Periodic cleanup of expired windows every minute
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of hits.entries()) {
      if (now >= record.resetTime) {
        hits.delete(key);
      }
    }
  }, 60000).unref(); // unref so it won't block server shutdown or tests

  return (req, res, next) => {
    const clientId = req.user?.id || req.ip || req.socket?.remoteAddress;
    const key = `${endpointName}:${clientId}`;

    const now = Date.now();
    let record = hits.get(key);

    if (!record || now >= record.resetTime) {
      record = {
        count: 1,
        resetTime: now + windowMs,
      };
      hits.set(key, record);
    } else {
      record.count += 1;
    }

    const remaining = Math.max(0, max - record.count);
    const retryAfterSeconds = Math.ceil((record.resetTime - now) / 1000);

    res.setHeader('X-RateLimit-Limit', max);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetTime / 1000));

    if (record.count > max) {
      res.setHeader('Retry-After', retryAfterSeconds);
      return res.status(429).json({
        error: message,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfter: retryAfterSeconds,
      });
    }

    next();
  };
};


const windowMs = Number(process.env.PUBLIC_API_RATE_LIMIT_WINDOW_MS) || 60000;
export const publicApiRateLimiter = createRateLimiter({
  windowMs, max: Number(process.env.PUBLIC_API_RATE_LIMIT_MAX_REQUESTS) || 60, endpointName: 'public-api'
});
export const publicSearchRateLimiter = createRateLimiter({
  windowMs, max: Number(process.env.PUBLIC_SEARCH_RATE_LIMIT_MAX_REQUESTS) || 20, endpointName: 'public-search'
});
export const authLimiter = createRateLimiter({
  windowMs: 60000, max: Number(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS) || 10, endpointName: 'auth'
});

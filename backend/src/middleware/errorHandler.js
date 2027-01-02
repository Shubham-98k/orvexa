export const errorHandler = (err, req, res, next) => {
  if (err.media) return res.status(err.status).json({ error: err.message });
  const status = err.status || 500;
  console.error('[Error]', req.method, status);
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : 'Invalid request' });
};

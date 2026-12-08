import { globalSearch as searchRepository } from '../repositories/searchRepo.js';

export const globalSearch = async (req, res, next) => {
  try {
    const queryText = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!queryText) {
      return res.json({ posts: [], discussions: [], knowledge: [], circles: [], users: [] });
    }

    const results = await searchRepository(queryText, req.user?.id ?? null);
    res.json(results);
  } catch (err) {
    next(err);
  }
};

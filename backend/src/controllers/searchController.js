import {
  globalSearch as searchRepository,
  typedSearch,
} from '../repositories/searchRepo.js';

const SUPPORTED_TYPES = [
  'users',
  'posts',
  'discussions',
  'knowledge',
];

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const MAX_OFFSET = 100000;

export const globalSearch = async (req, res, next) => {
  try {
    const queryText =
      typeof req.query.q === 'string'
        ? req.query.q.trim()
        : '';

    const viewerId = req.user?.id ?? null;

    // Preserve existing untyped grouped search
    if (req.query.type === undefined) {
      if (!queryText) {
        return res.json({
          posts: [],
          discussions: [],
          knowledge: [],
          circles: [],
          users: [],
        });
      }

      const results = await searchRepository(
        queryText,
        viewerId
      );

      return res.json(results);
    }

    // Validate search query
    if (!queryText) {
      return res.status(400).json({
        error: 'Search query (q) is required.',
      });
    }

    // Validate type
    const type = req.query.type;

    if (
      typeof type !== 'string' ||
      !SUPPORTED_TYPES.includes(type)
    ) {
      return res.status(400).json({
        error: 'Invalid search type.',
        supportedTypes: SUPPORTED_TYPES,
      });
    }

    // Validate page
    const rawPage = req.query.page ?? String(DEFAULT_PAGE);
    const page = Number(rawPage);

    if (
      typeof rawPage !== 'string' ||
      !/^\d+$/.test(rawPage) ||
      !Number.isSafeInteger(page) ||
      page < 1
    ) {
      return res.status(400).json({
        error: 'Page must be a positive integer.',
      });
    }

    // Validate limit
    const rawLimit = req.query.limit ?? String(DEFAULT_LIMIT);
    const limit = Number(rawLimit);

    if (
      typeof rawLimit !== 'string' ||
      !/^\d+$/.test(rawLimit) ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > MAX_LIMIT
    ) {
      return res.status(400).json({
        error: `Limit must be between 1 and ${MAX_LIMIT}.`,
      });
    }

    // Prevent excessively large database offsets
    const offset = (page - 1) * limit;

    if (
      !Number.isSafeInteger(offset) ||
      offset > MAX_OFFSET
    ) {
      return res.status(400).json({
        error: 'Page offset is too large.',
      });
    }

    // Normalize leading @ for user searches
    const normalizedTerm =
      type === 'users'
        ? queryText.replace(/^@+/, '').trim()
        : queryText;

    if (!normalizedTerm) {
      return res.status(400).json({
        error: 'Search query (q) is required.',
      });
    }

    const results = await typedSearch({
      term: normalizedTerm,
      type,
      viewerId,
      page,
      limit,
    });

    return res.json(results);
  } catch (err) {
    next(err);
  }
};

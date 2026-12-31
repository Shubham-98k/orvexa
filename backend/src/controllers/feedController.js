import { getFeedContent, getFeedItemExtras, getFollowedUserIds } from '../repositories/feedRepo.js';
import { recordPostFeedActivity } from '../repositories/feedActivityRepo.js';
import {
  calculateTrendingScore,
  calculateForYouScore,
  normalizeFeedItem,
  interleaveFeedItems,
} from '../services/feedRankingService.js';

const contentTypes = ['discussion', 'post', 'knowledge'];

export const recordFeedActivity = async (req, res, next) => {
  const { postId, sessionId, eventType, feedMode } = req.body || {};
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (typeof postId !== 'string' || !uuid.test(postId) ||
      typeof sessionId !== 'string' || !uuid.test(sessionId) ||
      !['impression', 'open'].includes(eventType) ||
      !['for-you', 'following', 'latest', 'trending'].includes(feedMode)) {
    return res.status(400).json({ error: 'Invalid feed activity.' });
  }

  try {
    await recordPostFeedActivity({
      viewerId: req.user?.id ?? null,
      postId,
      sessionId,
      eventType,
      feedMode,
    });

    return res.sendStatus(204);
  } catch (err) {
    return next(err);
  }
};

const loadContent = async (viewerId, authorIds, limit, getFeedContent) => {
  const sets = await Promise.all(
    contentTypes.map((type) =>
      getFeedContent(type, viewerId, { authorIds, limit })
    )
  );

  const currentUser = viewerId ? { id: viewerId } : null;

  return sets.flatMap((items, index) =>
    items.map((item) => normalizeFeedItem(item, contentTypes[index], currentUser))
  );
};

const newestFirst = (left, right) => {
  const difference = new Date(right.createdAt) - new Date(left.createdAt);
  return difference || right.id.localeCompare(left.id);
};

export const paginateFeedItems = (items, page, limit) => {
  const skip = (page - 1) * limit;

  return {
    items: items.slice(skip, skip + limit),
    hasMore: skip + limit < items.length,
  };
};

export const createUnifiedFeedController = ({
  getFeedContent: loadFeedContent = getFeedContent,
  getFeedItemExtras: loadExtras = getFeedItemExtras,
  getFollowedUserIds: loadFollowedIds = getFollowedUserIds,
} = {}) => async (req, res, next) => {
  try {
    const filter = String(req.query.filter || 'for-you').toLowerCase().trim();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const viewerId = req.user?.id ?? null;
    const allowedFilters = ['for-you', 'trending', 'following', 'latest'];

    if (!allowedFilters.includes(filter)) {
      return res.status(400).json({
        error: `Invalid feed filter '${filter}'. Supported: ${allowedFilters.join(', ')}`,
      });
    }

    if (filter === 'following' && !req.user) {
      return res.status(401).json({
        error: 'Please log in to view posts from people you follow.',
        code: 'AUTHENTICATION_REQUIRED',
      });
    }

    let authorIds = null;

    if (filter === 'following') {
      authorIds = await loadFollowedIds(viewerId);

      if (authorIds.length === 0) {
        return res.json({
          items: [],
          page,
          limit,
          hasMore: false,
          emptyReason: 'no_follows',
        });
      }
    }

    const candidateLimit = filter === 'following'
      ? skip + limit + 1
      : filter === 'latest'
        ? skip + limit + 1
        : Math.max(100, (skip + limit) * 2);

    let items = await loadContent(
      viewerId,
      authorIds,
      candidateLimit,
      loadFeedContent
    );

    if (filter === 'latest' || filter === 'following') {
      items.sort(newestFirst);
    } else {
      const followedIds = filter === 'for-you' && viewerId
        ? new Set(await loadFollowedIds(viewerId))
        : new Set();

      const ranked = items
        .map((item) => ({
          item,
          score: filter === 'trending'
            ? calculateTrendingScore(item, item.type)
            : calculateForYouScore(item, item.type, followedIds),
        }))
        .sort((left, right) =>
          right.score - left.score || newestFirst(left.item, right.item)
        )
        .map(({ item }) => item);

      items = interleaveFeedItems(ranked);
    }

    const pagination = paginateFeedItems(items, page, limit);
    const pageItems = await loadExtras(pagination.items, viewerId);

    res.json({
      items: pageItems,
      page,
      limit,
      hasMore: pagination.hasMore,
    });
  } catch (err) {
    next(err);
  }
};

export const getUnifiedFeed = createUnifiedFeedController();
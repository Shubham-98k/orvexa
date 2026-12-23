import assert from 'node:assert/strict';
import { mock } from 'node:test';

const repositoryUrl = new URL('../src/repositories/feedRepo.js', import.meta.url).href;
const posts = Array.from({ length: 35 }, (_, index) => ({
  id: `post-${index + 1}`,
  authorId: 'author-1',
  authorName: 'Test Author',
  authorInitials: 'TA',
  authorColor: 'purple',
  body: `Post ${index + 1}`,
  likeCount: 0,
  commentsCount: 0,
  likes: [],
  createdAt: new Date(Date.UTC(2026, 0, 35 - index)).toISOString(),
}));

mock.module(repositoryUrl, {
  exports: {
    getFeedContent: async (type, _viewerId, { limit }) => {
      if (type !== 'post') return [];
      return posts.slice(0, limit);
    },
    getFeedItemExtras: async (items) => items,
    getFollowedUserIds: async () => [],
  },
});

const { getUnifiedFeed } = await import('../src/controllers/feedController.js');

const response = () => ({
  statusCode: null,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const run = async () => {
  const pageSizes = [];
  const allIds = [];

  for (let page = 1; page <= 4; page += 1) {
    const res = response();
    await getUnifiedFeed(
      { query: { filter: 'for-you', page: String(page), limit: '10' }, user: null },
      res,
      (error) => { throw error; }
    );

    pageSizes.push(res.body.items.length);
    allIds.push(...res.body.items.map((item) => item.id));
    assert.equal(res.body.hasMore, page < 4);
  }

  assert.deepEqual(pageSizes, [10, 10, 10, 5]);
  assert.equal(new Set(allIds).size, allIds.length);
};

await run();
console.log('pr42 tests passed');

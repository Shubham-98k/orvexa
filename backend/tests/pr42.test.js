import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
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
  namedExports: {
    getFeedContent: async (type, _viewerId, { limit }) => {
      if (type !== 'post') return [];
      return posts.slice(0, limit);
    },
    getFeedItemExtras: async (items) => items,
    getFollowedUserIds: async () => ['author-1'],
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
      { query: { filter: 'following', page: String(page), limit: '10' }, user: { id: 'viewer-1' } },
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

test('editing a post rejects empty and whitespace-only content with HTTP 400', async () => {
  process.env.DATABASE_URL ||= 'postgres://test:test@localhost:5432/test';
  const { updatePost } = await import('../src/controllers/postController.js');
  const postId = '11111111-1111-4111-8111-111111111111';

  for (const body of ['', '   \n\t']) {
    const res = response();
    await updatePost(
      { params: { postId }, user: { id: '22222222-2222-4222-8222-222222222222' }, body: { body } },
      res,
      (error) => { throw error; }
    );
    assert.equal(res.statusCode, 400);
  }
});

test('editing a post with valid content succeeds', async () => {
  process.env.DATABASE_URL ||= 'postgres://test:test@localhost:5432/test';
  const postId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const originalQuery = pg.Pool.prototype.query;
  pg.Pool.prototype.query = async function (text) {
    if (text.includes('FROM posts p')) {
      return {
        rows: [{
          id: postId,
          authorId: userId,
          authorName: 'Test User',
          authorInitials: 'TU',
          authorColor: '#123456',
        }],
      };
    }
    if (text.includes('UPDATE posts')) {
      return { rows: [{ id: postId, authorId: userId, body: 'Updated content' }] };
    }
    return { rows: [] };
  };

  try {
    const { updatePost } = await import('../src/controllers/postController.js');
    const res = response();
    await updatePost(
      { params: { postId }, user: { id: userId }, body: { body: 'Updated content' } },
      res,
      (error) => { throw error; }
    );
    assert.equal(res.statusCode, null);
    assert.equal(res.body.success, true);
    assert.equal(res.body.post.body, 'Updated content');
  } finally {
    pg.Pool.prototype.query = originalQuery;
  }
});

console.log('pr42 tests passed');

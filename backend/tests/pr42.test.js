import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { paginateFeedItems } from '../src/controllers/feedController.js';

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

test('following feed pagination continues beyond page 2 without duplicates', () => {
  const items = Array.from({ length: 40 }, (_, index) => ({
    id: `item-${index + 1}`,
  }));
  const pages = [1, 2, 3, 4].map((page) => paginateFeedItems(items, page, 10).items);

  assert.deepEqual(pages.map((page) => page.length), [10, 10, 10, 10]);
  assert.equal(new Set(pages.flat().map((item) => item.id)).size, 40);
});

test('following feed hasMore is true on intermediate pages and false on the last page', () => {
  const items = Array.from({ length: 35 }, (_, index) => ({ id: `item-${index + 1}` }));

  assert.equal(paginateFeedItems(items, 1, 10).hasMore, true);
  assert.equal(paginateFeedItems(items, 2, 10).hasMore, true);
  assert.equal(paginateFeedItems(items, 3, 10).hasMore, true);
  assert.equal(paginateFeedItems(items, 4, 10).hasMore, false);
});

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

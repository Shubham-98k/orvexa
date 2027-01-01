import assert from 'node:assert/strict';
import test, { beforeEach, mock } from 'node:test';

let rankedRows = [];
let verifiedRows = [];
const calls = [];

const databaseUrl = new URL('../src/db/client.js', import.meta.url).href;
mock.module(databaseUrl, {
  namedExports: {
    query: async (sql, params) => {
      calls.push({ sql, params });
      return sql.includes('websearch_to_tsquery')
        ? { rows: rankedRows }
        : { rows: verifiedRows };
    },
    withTransaction: async () => {
      throw new Error('Transactions are not used in Knowledge retrieval tests');
    },
  },
});

const { retrievePublicKnowledgeArticles } = await import('../src/repositories/searchRepo.js');
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const article = (number, overrides = {}) => ({
  id: id(number),
  title: `Article ${number}`,
  authorName: `Author ${number}`,
  subtitle: '',
  summary: '',
  content: '',
  body: [{ type: 'paragraph', content: `Useful paragraph for article ${number}.` }],
  ...overrides,
});

beforeEach(() => {
  rankedRows = [];
  verifiedRows = [];
  calls.length = 0;
});

test('retrieves public published articles with the Knowledge reader route as the source', async () => {
  const row = article(1, {
    title: 'Public guide',
    body: [
      { type: 'heading2', content: 'Useful heading' },
      { type: 'image', content: 'ignore this image' },
      { type: 'paragraph', content: 'A relevant explanation.' },
    ],
  });
  rankedRows = [{ id: row.id, relevance: 0.9 }];
  verifiedRows = [row];

  const results = await retrievePublicKnowledgeArticles('relevant explanation');

  assert.equal(results.length, 1);
  assert.equal(results[0].title, row.title);
  assert.equal(results[0].authorName, row.authorName);
  assert.equal(results[0].sourceUrl, `/knowledge/${row.id}`);
  assert.match(results[0].context, /Useful heading/);
  assert.match(results[0].context, /A relevant explanation/);
  assert.doesNotMatch(results[0].context, /ignore this image/);
  assert.deepEqual(calls.map((call) => call.params), [['relevant explanation'], [[row.id]]]);
  assert.match(calls[0].sql, /k\.status = 'published'/);
  assert.match(calls[0].sql, /k\.visibility = 'public'/);
});

test('search filters all non-public and unpublished content, regardless of viewer access', async () => {
  rankedRows = [];

  assert.deepEqual(await retrievePublicKnowledgeArticles('search'), []);

  const sql = calls[0].sql;
  assert.match(sql, /k\.status = 'published'/);
  assert.match(sql, /k\.visibility = 'public'/);
  assert.doesNotMatch(sql, /accessibleContentSql/);
});

test('searches title, subtitle, summary, and flattened content using ranked full-text results', async () => {
  rankedRows = [
    { id: id(2), relevance: 0.9 },
    { id: id(1), relevance: 0.5 },
  ];
  verifiedRows = [article(1), article(2)];

  const results = await retrievePublicKnowledgeArticles('distributed teams');

  assert.deepEqual(results.map((result) => result.id), [id(2), id(1)]);
  assert.deepEqual(calls[0].params, ['distributed teams']);
  assert.match(calls[0].sql, /websearch_to_tsquery\('english', \$1\)/);
  assert.match(calls[0].sql, /ts_rank\(/);
  assert.match(calls[0].sql, /COALESCE\(k\.title, ''\)/);
  assert.match(calls[0].sql, /COALESCE\(k\.subtitle, ''\)/);
  assert.match(calls[0].sql, /COALESCE\(k\.summary, ''\)/);
  assert.match(calls[0].sql, /COALESCE\(k\.content, ''\)/);
  assert.match(calls[0].sql, /ORDER BY relevance DESC, published_at DESC/);
  assert.match(calls[0].sql, /LIMIT 3/);
});

test('returns no results when search finds nothing and does not issue verification SQL', async () => {
  assert.deepEqual(await retrievePublicKnowledgeArticles('irrelevant'), []);
  assert.equal(calls.length, 1);
});

test('safely falls back to flattened content for missing, malformed, or unusable blocks', async () => {
  const fallbackRows = [
    article(1, { body: null, content: 'Fallback content for a missing body.' }),
    article(2, { body: '{invalid json', content: 'Fallback content for malformed JSON.' }),
    article(3, { body: [{ type: 'image', content: 'image only' }], content: 'Fallback for image-only body.' }),
  ];
  rankedRows = fallbackRows.map(({ id: articleId }, index) => ({ id: articleId, relevance: 1 - index }));
  verifiedRows = fallbackRows;

  const results = await retrievePublicKnowledgeArticles('fallback');

  assert.equal(results.length, 3);
  assert.match(results[0].context, /Fallback content for a missing body/);
  assert.match(results[1].context, /Fallback content for malformed JSON/);
  assert.match(results[2].context, /Fallback for image-only body/);
  assert.doesNotMatch(results[2].context, /image only/);
});

test('prioritizes question-relevant paragraphs over earlier unrelated content', async () => {
  const row = article(1, {
    body: [
      { type: 'paragraph', content: 'Unrelated background. '.repeat(180) },
      { type: 'heading2', content: 'API key rotation' },
      { type: 'paragraph', content: 'Rotate API keys on a regular schedule.' },
    ],
  });
  rankedRows = [{ id: row.id, relevance: 1 }];
  verifiedRows = [row];

  const results = await retrievePublicKnowledgeArticles('How should API keys rotate?');

  assert.equal(results.length, 1);
  assert.ok(results[0].context.indexOf('API key rotation') < results[0].context.indexOf('Unrelated background'));
  assert.match(results[0].context, /Rotate API keys on a regular schedule/);
});

test('keeps the relevant heading directly associated with its paragraph', async () => {
  const row = article(1, {
    body: [
      { type: 'heading2', content: 'General notes' },
      { type: 'paragraph', content: 'This section is not about storage.' },
      { type: 'heading2', content: 'Database indexing' },
      { type: 'paragraph', content: 'Indexing improves database lookup speed.' },
    ],
  });
  rankedRows = [{ id: row.id, relevance: 1 }];
  verifiedRows = [row];

  const results = await retrievePublicKnowledgeArticles('database indexing');

  assert.ok(results[0].context.indexOf('Database indexing\nIndexing improves database lookup speed.') >= 0);
});

test('caps retrieval at three articles and bounds per-article and total context', async () => {
  const rows = Array.from({ length: 5 }, (_, index) => article(index + 1, {
    title: `Long article ${index + 1}`,
    body: [
      { type: 'paragraph', content: 'Unrelated filler. '.repeat(200) },
      { type: 'heading2', content: 'Needle context' },
      { type: 'paragraph', content: 'Needle context is useful. '.repeat(200) },
    ],
  }));
  rankedRows = rows.map(({ id: articleId }, index) => ({ id: articleId, relevance: 1 - index / 10 }));
  verifiedRows = rows;

  const results = await retrievePublicKnowledgeArticles('needle context');
  const totalContextChars = results.reduce((total, result) => total + result.context.length, 0);

  assert.equal(results.length, 3);
  assert.ok(results.every((result) => result.context.length <= 2400));
  assert.ok(totalContextChars <= 6000);
  assert.ok(results.every((result) => result.context.includes('Needle context')));
  assert.ok(results.every((result) => !result.context.includes('Unrelated filler')));
  assert.match(calls[0].sql, /LIMIT 3/);
});

test('drops articles that become private or unpublished before final verification', async () => {
  const rows = [article(1), article(2), article(3)];
  rankedRows = rows.map(({ id: articleId }, index) => ({ id: articleId, relevance: 1 - index / 10 }));
  verifiedRows = [rows[2]];

  const results = await retrievePublicKnowledgeArticles('change visibility');

  assert.deepEqual(results.map((result) => result.id), [id(3)]);
  assert.match(calls[1].sql, /status = 'published'/);
  assert.match(calls[1].sql, /visibility = 'public'/);
  assert.deepEqual(calls[1].params, [[id(1), id(2), id(3)]]);
});

test('skips articles whose body and fallback content contain no usable text', async () => {
  const emptyArticle = article(1, {
    body: [{ type: 'paragraph', content: '  ' }, { type: 'heading2', content: 'Heading only' }],
    content: '  ',
  });
  rankedRows = [{ id: emptyArticle.id, relevance: 1 }];
  verifiedRows = [emptyArticle];

  assert.deepEqual(await retrievePublicKnowledgeArticles('empty'), []);
});

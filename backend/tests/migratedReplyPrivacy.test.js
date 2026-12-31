import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const userId = '11111111-1111-4111-8111-111111111111';
const draftId = '22222222-2222-4222-8222-222222222222';
const articleId = '33333333-3333-4333-8333-333333333333';
const postId = '44444444-4444-4444-8444-444444444444';
const removedReplyId = '55555555-5555-4555-8555-555555555555';
const activeReplyId = '66666666-6666-4666-8666-666666666666';
const ordinaryReplyId = '77777777-7777-4777-8777-777777777777';
const privateAuthorId = '88888888-8888-4888-8888-888888888888';
const newSnapshotId = '99999999-9999-4999-8999-999999999998';
const newDraftId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab';
const privateBody = 'raw private body saved in the old snapshot';
const privateAuthor = 'raw private author in the old snapshot';
const privateUsername = 'raw-private-username';

let mode = 'article';
let aiPrompt = '';
const queryCalls = [];
const persistedSnapshotUpdates = [];
const persistedAnalysisUpdates = [];
const metricQueries = [];

const unavailableReference = {
  sourceType: 'postReply',
  sourceId: removedReplyId,
  parentSourceId: null,
  authorId: privateAuthorId,
  authorName: privateAuthor,
  authorInitials: 'RP',
  authorColor: 'private-color',
  authorAvatar: 'private-avatar',
  authorUsername: privateUsername,
  body: privateBody,
  contentPreview: privateBody,
  previewText: privateBody,
  quoteText: privateBody,
  sourceText: privateBody,
  label: `Quote from ${privateAuthor}`,
};
const currentArticle = {
  id: articleId,
  authorId: userId,
  authorName: 'Article author',
  title: 'Source privacy test',
  content: 'Article body',
  sourceReferences: [
    unavailableReference,
    {
      sourceType: 'postReply',
      sourceId: activeReplyId,
      quoteText: 'Previously saved active quote',
    },
    {
      sourceType: 'postReply',
      sourceId: ordinaryReplyId,
      quoteText: 'Ordinary reply quote',
    },
  ],
  origin: { type: 'post', postId },
  status: 'published',
};
const rawSnapshotManifest = [{
  ...unavailableReference,
  selectionReason: 'representative',
}, {
  sourceType: 'post',
  sourceId: postId,
  parentSourceId: null,
  authorId: userId,
  authorName: 'Post author',
  contentPreview: 'Visible root post body',
  sourceText: 'Visible root post body',
  voteCount: 0,
  selectionReason: 'original_post',
}];
const storedDraft = {
  id: draftId,
  authorId: userId,
  title: 'Draft with an old source snapshot',
  sourceType: 'post',
  sourceId: postId,
  sourceSnapshotId: '99999999-9999-4999-8999-999999999999',
  sourceAnalysisId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  useSourceContext: true,
  sourceReferences: [unavailableReference],
  body: [],
  outline: [],
  topics: [],
  format: 'guide',
};

const dbClientUrl = new URL('../src/db/client.js', import.meta.url).href;
const analysisServiceUrl = new URL('../src/services/analysisPipelineService.js', import.meta.url).href;
const aiProviderUrl = new URL('../src/services/aiProviderService.js', import.meta.url).href;

const runQuery = async (sql, params = []) => {
  queryCalls.push(sql);
  if (mode === 'article') {
    if (sql.includes('FROM knowledge_articles k') && sql.includes('source_references AS "sourceReferences"')) {
      return { rows: [{ ...currentArticle }] };
    }
    if (sql.includes('SELECT pr.id::text AS id')) {
      return { rows: [{ id: activeReplyId }, { id: ordinaryReplyId }] };
    }
    if (sql.includes('SELECT pr.id::text AS "id"')) {
      return {
        rows: [
          {
            id: activeReplyId,
            authorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            authorName: 'Active author',
            authorInitials: 'AA',
            authorColor: 'teal',
            body: 'Current active migrated reply',
          },
          {
            id: ordinaryReplyId,
            authorId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            authorName: 'Ordinary author',
            authorInitials: 'OA',
            authorColor: 'blue',
            body: 'Current ordinary post reply',
          },
        ],
      };
    }
    if (sql.includes('FROM knowledge_articles k')) return { rows: [] };
    if (sql.includes('FROM posts p JOIN users u')) return { rows: [] };
    if (sql.includes('FROM circles')) return { rows: [] };
    if (sql.includes('FROM saves WHERE')) {
      return { rows: [{ isSaved: false, hasVotedHelpful: false, isFollowingAuthor: false }] };
    }
  }
  if (mode === 'draft') {
    if (sql.includes('FROM knowledge_drafts d')) return { rows: [{ ...storedDraft }] };
    if (sql.includes('FROM source_snapshots')) {
      return {
        rows: [{
          id: storedDraft.sourceSnapshotId,
          sourceType: 'post',
          sourceId: postId,
          sourceAuthorId: userId,
          sourceAuthorName: 'Post author',
          totalEligibleSources: 2,
          uniqueContributors: 2,
          selectedCount: 2,
          snapshotBoundaryTime: new Date('2026-01-04T00:00:00Z'),
          sourceManifest: rawSnapshotManifest,
          selectionCriteria: { includeReplies: true },
        }],
      };
    }
    if (sql.includes('FROM source_analyses')) {
      return {
        rows: [{
          id: storedDraft.sourceAnalysisId,
          stats: {
            totalAnalyzed: 2,
            uniqueContributors: 2,
            sampledCount: 2,
            averageEngagement: 4,
            topKeywords: [{ keyword: 'private-derived-keyword', score: 1 }],
          },
          themes: [{ label: 'Private-derived-keyword', summary: 'Derived from removed body' }],
          suggestedOutline: [{ heading: 'Private-derived-keyword' }],
        }],
      };
    }
    if (sql.includes('UPDATE source_snapshots')) {
      persistedSnapshotUpdates.push(params);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('UPDATE source_analyses')) {
      persistedAnalysisUpdates.push(params);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('LEFT JOIN post_replies pr')) {
      metricQueries.push(sql);
      return { rows: [{ totalEligibleSources: 1, uniqueContributors: 1 }] };
    }
    if (sql.includes('SELECT pr.id::text AS id')) return { rows: [] };
  }
  if (mode === 'snapshot') {
    if (sql.includes('FROM posts p')) {
      return {
        rows: [{
          id: postId,
          authorId: userId,
          authorName: 'Post owner',
          authorInitials: 'PO',
          authorColor: 'green',
          title: 'Snapshot source post',
          body: 'Visible root post body',
          category: null,
          tags: [],
          circleId: null,
          circleName: null,
          visibility: 'public',
          createdAt: new Date('2026-01-01T00:00:00Z'),
        }],
      };
    }
    if (sql.includes('COUNT(*)::int AS total') && sql.includes('FROM post_replies pr')) {
      return { rows: [{ total: 2 }] };
    }
    if (sql.includes('SELECT pr.id::text AS "sourceId"')) {
      return {
        rows: [
          {
            sourceId: activeReplyId,
            parentSourceId: null,
            authorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            authorName: 'Active author',
            authorInitials: 'AA',
            authorColor: 'teal',
            body: 'Visible active migrated reply',
            createdAt: new Date('2026-01-02T00:00:00Z'),
          },
          {
            sourceId: ordinaryReplyId,
            parentSourceId: null,
            authorId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            authorName: 'Ordinary author',
            authorInitials: 'OA',
            authorColor: 'blue',
            body: 'Visible ordinary post reply',
            createdAt: new Date('2026-01-03T00:00:00Z'),
          },
        ],
      };
    }
    if (sql.includes('COUNT(DISTINCT pr.author_id)')) {
      return { rows: [{ total: 2, sourceAuthorReplied: false }] };
    }
    if (sql.includes('INSERT INTO source_snapshots')) {
      return {
        rows: [{
          id: newSnapshotId,
          sourceType: 'post',
          sourceId: postId,
          sourceTitle: 'Snapshot source post',
          sourceText: 'Visible root post body',
          sourceAuthorId: userId,
          sourceAuthorName: 'Post owner',
          selectionCriteria: JSON.parse(params[7]),
          sourceManifest: JSON.parse(params[8]),
          totalEligibleSources: params[9],
          uniqueContributors: params[10],
          selectedCount: params[11],
        }],
      };
    }
    if (sql.includes('INSERT INTO knowledge_drafts')) return { rows: [{ id: newDraftId }] };
    if (sql.includes('FROM knowledge_drafts d')) {
      return {
        rows: [{
          id: newDraftId,
          authorId: userId,
          sourceReferences: [],
          sourceSnapshotId: newSnapshotId,
        }],
      };
    }
    if (sql.includes('SELECT pr.id::text AS id')) {
      return { rows: [{ id: activeReplyId }, { id: ordinaryReplyId }] };
    }
  }
  if (mode === 'ai') {
    if (sql.includes('FROM knowledge_drafts')) return { rows: [{ ...storedDraft }] };
    if (sql.includes('FROM source_snapshots')) {
      return {
        rows: [{
          sourceType: 'post',
          sourceId: postId,
          sourceTitle: 'Post source',
          sourceText: 'Visible root post text',
          sourceManifest: rawSnapshotManifest,
          selectionCriteria: { includeReplies: true },
          totalEligibleSources: 2,
          uniqueContributors: 2,
        }],
      };
    }
    if (sql.includes('LEFT JOIN post_replies pr')) {
      metricQueries.push(sql);
      return { rows: [{ totalEligibleSources: 1, uniqueContributors: 1 }] };
    }
    if (sql.includes('FROM posts p')) return { rows: [{ id: postId, title: 'Post source' }] };
    if (sql.includes('FROM post_replies pr JOIN posts p')) return { rows: [] };
  }
  throw new Error(`Unexpected ${mode} test query: ${sql}`);
};

mock.module(dbClientUrl, {
  exports: {
    query: runQuery,
    withTransaction: async (callback) => callback({ query: runQuery }),
  },
});
mock.module(analysisServiceUrl, {
  exports: {
    runZeroCostAnalysis: async ({ snapshot, rawItems }) => ({
      id: 'analysis-id',
      stats: {
        totalAnalyzed: snapshot.totalEligibleSources,
        uniqueContributors: snapshot.uniqueContributors,
        sampledCount: rawItems.length,
        averageEngagement: rawItems.length
          ? rawItems.reduce((sum, item) => sum + (item.voteCount || 0), 0) / rawItems.length
          : 0,
        topKeywords: [],
      },
      themes: [],
      suggestedOutline: [],
      status: 'ready',
    }),
  },
});
mock.module(aiProviderUrl, {
  exports: {
    AIServiceError: class AIServiceError extends Error {
      constructor(message, options = {}) {
        super(message);
        this.status = options.status;
        this.code = options.code;
      }
    },
    aiAssist: async () => ({}),
    aiDraftArticle: async () => ({}),
    aiDraftSection: async () => ({}),
    aiGenerateOutline: async ({ userPrompt }) => {
      aiPrompt = userPrompt;
      return { sections: [] };
    },
    aiReviewDraft: async () => ({}),
    aiRewriteSelection: async () => ({}),
    checkAIAvailability: async () => ({}),
    getPostgresAISpendingStats: async () => ({}),
  },
});

const {
  createDraftFromPost,
  getArticleSources,
  getDraftById,
  getKnowledgeById,
} = await import('../src/controllers/knowledgeController.js');
const { generateOutline } = await import('../src/controllers/aiController.js');

const invoke = async (handler, req) => {
  let response;
  let nextError;
  await handler(req, {
    status() { return this; },
    json(value) { response = value; return value; },
  }, (error) => { nextError = error; });
  if (nextError) throw nextError;
  return response;
};

test('article source resolution redacts unavailable migrated replies but retains active and normal replies', async () => {
  mode = 'article';
  const response = await invoke(getArticleSources, {
    params: { articleId },
    user: { id: userId },
  });
  const removed = response.sources.find(({ sourceId }) => sourceId === removedReplyId);
  const active = response.sources.find(({ sourceId }) => sourceId === activeReplyId);
  const ordinary = response.sources.find(({ sourceId }) => sourceId === ordinaryReplyId);

  assert.equal(removed.isAvailable, false);
  assert.equal(removed.authorId, null);
  assert.equal(removed.authorName, null);
  assert.equal(removed.body, '');
  assert.equal(removed.sourceText, '');
  assert.equal(removed.quoteText, 'Earlier contribution removed');
  assert.equal(active.isAvailable, true);
  assert.equal(active.authorName, 'Active author');
  assert.equal(active.previewText, 'Current active migrated reply');
  assert.equal(ordinary.isAvailable, true);
  assert.equal(ordinary.authorName, 'Ordinary author');
  assert.equal(ordinary.previewText, 'Current ordinary post reply');

  const serialized = JSON.stringify(removed);
  for (const secret of [privateBody, privateAuthor, privateUsername, privateAuthorId, 'private-avatar']) {
    assert.equal(serialized.includes(secret), false, `${secret} must not be returned`);
  }

  const articleResponse = await invoke(getKnowledgeById, {
    params: { articleId },
    user: { id: userId },
  });
  const articleReference = articleResponse.article.sourceReferences.find(
    ({ sourceId }) => sourceId === removedReplyId
  );
  assert.equal(articleReference.authorName, null);
  assert.equal(articleReference.quoteText, 'Earlier contribution removed');
});

test('stored snapshots and draft source references redact stale private fields at read time', async () => {
  mode = 'draft';
  const response = await invoke(getDraftById, {
    params: { draftId },
    user: { id: userId },
  });
  const safeDraftReference = response.draft.sourceReferences[0];
  const safeSnapshotReference = response.snapshot.sourceManifest.find(
    ({ sourceType }) => sourceType === 'postReply'
  );
  for (const item of [safeDraftReference, safeSnapshotReference]) {
    assert.equal(item.authorId, null);
    assert.equal(item.authorName, null);
    assert.equal(item.authorUsername, null);
    assert.equal(item.contentPreview, 'Earlier contribution removed');
    assert.equal(item.quoteText, 'Earlier contribution removed');
    assert.equal(item.label, 'Earlier contribution removed');
  }
  const serialized = JSON.stringify(response);
  for (const secret of [privateBody, privateAuthor, privateUsername, privateAuthorId, 'private-avatar']) {
    assert.equal(serialized.includes(secret), false, `${secret} must not be returned`);
  }
  assert.deepEqual(response.analysis.stats.topKeywords, []);
  assert.deepEqual(response.analysis.themes, []);
  assert.deepEqual(response.analysis.suggestedOutline, []);
  assert.equal(response.snapshot.totalEligibleSources, 1);
  assert.equal(response.snapshot.uniqueContributors, 1);
  assert.equal(response.snapshot.selectedCount, 1);
  assert.equal(response.analysis.stats.totalAnalyzed, 1);
  assert.equal(response.analysis.stats.uniqueContributors, 1);
  assert.equal(response.analysis.stats.sampledCount, 1);
  assert.equal(response.analysis.stats.averageEngagement, 0);
  assert.equal(serialized.includes('private-derived-keyword'), false);
  assert.equal(persistedSnapshotUpdates.length, 1);
  assert.deepEqual(persistedSnapshotUpdates[0].slice(1), [1, 1, 1]);
  const snapshotUpdate = queryCalls.find((sql) => sql.includes('UPDATE source_snapshots'));
  assert.ok(snapshotUpdate);
  assert.doesNotMatch(snapshotUpdate, /source_manifest\s*=/);
  assert.equal(persistedAnalysisUpdates.length, 1);
  assert.deepEqual(JSON.parse(persistedAnalysisUpdates[0][1]), response.analysis.stats);
  assert.equal(JSON.parse(persistedAnalysisUpdates[0][1]).averageEngagement, 0);
  assert.ok(metricQueries.some((sql) => (
    sql.includes('COUNT(DISTINCT pr.author_id)')
    && sql.includes('COUNT(pr.id)')
    && sql.includes('pr.migrated_to_contribution_id IS NULL')
    && sql.includes("linked_dc.status = 'active'")
  )));
});

test('new Knowledge snapshots include only active migrated and ordinary post replies', async () => {
  mode = 'snapshot';
  queryCalls.length = 0;
  const response = await invoke(createDraftFromPost, {
    params: { postId },
    body: { includeReplies: true },
    user: { id: userId },
  });
  const replyItems = response.snapshot.sourceManifest.filter(({ sourceType }) => sourceType === 'postReply');

  assert.deepEqual(replyItems.map(({ sourceId }) => sourceId), [activeReplyId, ordinaryReplyId]);
  assert.equal(response.snapshot.totalEligibleSources, 3);
  assert.equal(response.snapshot.uniqueContributors, 3);
  assert.equal(JSON.stringify(response.snapshot).includes(privateBody), false);
  const countQuery = queryCalls.find((sql) => sql.includes('COUNT(*)::int AS total') && sql.includes('FROM post_replies pr'));
  const sourceQuery = queryCalls.find((sql) => sql.includes('SELECT pr.id::text AS "sourceId"'));
  assert.match(countQuery, /LEFT JOIN discussion_contributions linked_dc/);
  assert.match(countQuery, /linked_dc\.status = 'active'/);
  assert.match(sourceQuery, /linked_dc\.status = 'active'/);
});

test('AI source validation excludes an inactive migrated reply from an old snapshot', async () => {
  mode = 'ai';
  aiPrompt = '';
  const response = await invoke(generateOutline, {
    body: { draftId, topic: 'Privacy validation' },
    user: { id: userId },
  });

  assert.deepEqual(response, { outline: { sections: [] } });
  const prompt = JSON.parse(aiPrompt);
  assert.match(prompt.sourceContext.content, /Visible root post text/);
  assert.equal(prompt.sourceContext.content.includes(privateBody), false);
  assert.equal(prompt.sourceContext.content.includes(privateAuthor), false);
  assert.equal(prompt.sourceContext.totalEligibleSources, 1);
  assert.equal(prompt.sourceContext.uniqueContributors, 1);
  assert.ok(metricQueries.some((sql) => (
    sql.includes('COUNT(DISTINCT pr.author_id)')
    && sql.includes('pr.migrated_to_contribution_id IS NULL')
    && sql.includes("linked_dc.status = 'active'")
  )));
});

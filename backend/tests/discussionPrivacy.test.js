import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const discussionId = '11111111-1111-4111-8111-111111111111';
const authorId = '22222222-2222-4222-8222-222222222222';
const activeAuthorId = '33333333-3333-4333-8333-333333333333';
const childAuthorId = '88888888-8888-4888-8888-888888888888';
const removedId = '44444444-4444-4444-8444-444444444444';
const hiddenId = '55555555-5555-4555-8555-555555555555';
const activeMigratedId = '99999999-9999-4999-8999-999999999999';
const childId = '66666666-6666-4666-8666-666666666666';
const postId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const originalReplyId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const hiddenReplyId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const activeReplyId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const childReplyId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ordinaryReplyId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

const privateRemovedBody = 'raw private removed body';
const privateRemovedAuthor = 'raw private removed author';
const privateRemovedUsername = 'raw-removed-username';
const privateHiddenBody = 'raw private moderator-hidden body';
const privateHiddenAuthor = 'raw private hidden author';
const privateHiddenUsername = 'raw-hidden-username';

const rawContributions = [
  {
    id: removedId,
    discussionId,
    parentContributionId: null,
    authorId,
    authorName: privateRemovedAuthor,
    authorInitials: 'PR',
    authorColor: 'private-red',
    authorAvatar: 'private-removed-avatar',
    authorUsername: privateRemovedUsername,
    body: privateRemovedBody,
    votes: 2,
    status: 'active',
    depth: 0,
    originPostReplyId: originalReplyId,
    isMigratedFromPost: true,
  },
  {
    id: hiddenId,
    discussionId,
    parentContributionId: null,
    authorId: activeAuthorId,
    authorName: privateHiddenAuthor,
    authorInitials: 'PH',
    authorColor: 'private-orange',
    authorAvatar: 'private-hidden-avatar',
    authorUsername: privateHiddenUsername,
    body: privateHiddenBody,
    votes: 1,
    status: 'hidden',
    depth: 0,
    originPostReplyId: hiddenReplyId,
    isMigratedFromPost: true,
  },
  {
    id: activeMigratedId,
    discussionId,
    parentContributionId: null,
    authorId: activeAuthorId,
    authorName: 'Active Migrated Author',
    authorInitials: 'AM',
    authorColor: 'teal',
    authorAvatar: 'active-avatar',
    authorUsername: 'active-migrated',
    body: 'Visible active migrated reply',
    votes: 3,
    status: 'active',
    depth: 0,
    originPostReplyId: activeReplyId,
    isMigratedFromPost: true,
  },
  {
    id: childId,
    discussionId,
    parentContributionId: removedId,
    authorId: childAuthorId,
    authorName: 'Visible Child Author',
    authorInitials: 'VC',
    authorColor: 'blue',
    authorAvatar: 'child-avatar',
    authorUsername: 'visible-child',
    body: 'Visible child reply',
    votes: 0,
    status: 'active',
    depth: 1,
    originPostReplyId: childReplyId,
    isMigratedFromPost: true,
  },
];

const rawPostReplies = [
  {
    id: originalReplyId,
    postId,
    parentReplyId: null,
    authorId,
    authorName: privateRemovedAuthor,
    authorInitials: 'PR',
    authorColor: 'private-red',
    authorAvatar: 'private-removed-avatar',
    authorUsername: privateRemovedUsername,
    authorHeadline: 'private removed headline',
    body: privateRemovedBody,
    migratedToContributionId: removedId,
  },
  {
    id: hiddenReplyId,
    postId,
    parentReplyId: null,
    authorId: activeAuthorId,
    authorName: privateHiddenAuthor,
    authorInitials: 'PH',
    authorColor: 'private-orange',
    authorAvatar: 'private-hidden-avatar',
    authorUsername: privateHiddenUsername,
    authorHeadline: 'private hidden headline',
    body: privateHiddenBody,
    migratedToContributionId: hiddenId,
  },
  {
    id: activeReplyId,
    postId,
    parentReplyId: null,
    authorId: activeAuthorId,
    authorName: 'Active Migrated Author',
    authorInitials: 'AM',
    authorColor: 'teal',
    authorAvatar: 'active-avatar',
    authorUsername: 'active-migrated',
    authorHeadline: 'Active profile',
    body: 'Visible active migrated reply',
    migratedToContributionId: activeMigratedId,
  },
  {
    id: childReplyId,
    postId,
    parentReplyId: originalReplyId,
    authorId: childAuthorId,
    authorName: 'Visible Child Author',
    authorInitials: 'VC',
    authorColor: 'blue',
    authorAvatar: 'child-avatar',
    authorUsername: 'visible-child',
    authorHeadline: 'Child profile',
    body: 'Visible child reply',
    migratedToContributionId: childId,
  },
  {
    id: ordinaryReplyId,
    postId,
    parentReplyId: null,
    authorId: childAuthorId,
    authorName: 'Ordinary Post Reply Author',
    authorInitials: 'OP',
    authorColor: 'purple',
    authorAvatar: 'ordinary-avatar',
    authorUsername: 'ordinary-author',
    authorHeadline: 'Ordinary profile',
    body: 'Unmigrated post reply stays unchanged',
    migratedToContributionId: null,
  },
];

const discussionRow = {
  id: discussionId,
  authorId,
  authorName: 'Discussion Author',
  title: 'Test discussion',
  body: 'Discussion body',
  originPostId: postId,
  commentsCount: 3,
  contributorsCount: 3,
  votes: 4,
  viewerVoted: false,
  isSaved: true,
};

const postRow = {
  id: postId,
  authorId,
  authorName: 'Post Author',
  title: 'Original post',
  body: 'Original post body',
  status: 'published',
  likeCount: 0,
  commentCount: rawPostReplies.length,
  saveCount: 1,
  convertedToDiscussionId: discussionId,
  likes: [],
  hasLiked: false,
  isSaved: true,
};

const resetFixtures = () => {
  rawContributions[0].status = 'active';
};

const queryCalls = [];
const dbClientUrl = new URL('../src/db/client.js', import.meta.url).href;

const projectDiscussionContribution = (row) => {
  const inactive = ['removed', 'hidden'].includes(row.status);
  return {
    ...row,
    authorId: inactive ? null : row.authorId,
    authorName: inactive ? null : row.authorName,
    authorInitials: inactive ? null : row.authorInitials,
    authorColor: inactive ? null : row.authorColor,
    authorAvatar: inactive ? null : row.authorAvatar,
    authorUsername: inactive ? null : row.authorUsername,
    body: inactive ? 'Earlier contribution removed' : row.body,
  };
};

const projectPostReply = (row) => {
  const linked = rawContributions.find(({ id }) => id === row.migratedToContributionId);
  const inactive = Boolean(row.migratedToContributionId)
    && (!linked || linked.status !== 'active');
  return {
    ...row,
    authorId: inactive ? null : row.authorId,
    authorName: inactive ? null : row.authorName,
    authorInitials: inactive ? null : row.authorInitials,
    authorColor: inactive ? null : row.authorColor,
    authorAvatar: inactive ? null : row.authorAvatar,
    authorUsername: inactive ? null : row.authorUsername,
    authorHeadline: inactive ? null : row.authorHeadline,
    body: inactive ? 'Earlier contribution removed' : row.body,
  };
};

const runQuery = async (sql, params = []) => {
  queryCalls.push(sql);
  if (sql.includes("SET status = 'removed'")) {
    const contribution = rawContributions.find(({ id }) => id === params[0]);
    if (!contribution || contribution.status !== 'active') return { rows: [], rowCount: 0 };
    contribution.status = 'removed';
    return { rows: [{ id: contribution.id }], rowCount: 1 };
  }
  if (sql.includes('COUNT(*)::int AS contributions')) {
    const active = rawContributions.filter(({ status }) => status === 'active');
    return {
      rows: [{
        contributions: active.length,
        contributors: new Set(active.map(({ authorId: id }) => id)).size,
      }],
      rowCount: 1,
    };
  }
  if (sql.includes('FROM discussions d')) return { rows: [{ ...discussionRow }], rowCount: 1 };
  if (sql.includes('FROM discussions WHERE id = $1')) {
    return {
      rows: [{
        id: discussionId,
        title: 'Test discussion',
        commentsCount: 2,
        contributorsCount: 2,
        votes: 4,
        status: 'open',
        category: 'General',
      }],
      rowCount: 1,
    };
  }
  if (sql.includes('FROM discussion_contributions dc')) {
    return { rows: rawContributions.map(projectDiscussionContribution), rowCount: rawContributions.length };
  }
  if (sql.includes('UPDATE discussions')) return { rows: [], rowCount: 1 };
  if (sql.includes('FROM posts p')) return { rows: [{ ...postRow }], rowCount: 1 };
  if (sql.includes('FROM post_replies r JOIN users u')) {
    return { rows: rawPostReplies.map(projectPostReply), rowCount: rawPostReplies.length };
  }
  throw new Error(`Unexpected test query: ${sql}`);
};

mock.module(dbClientUrl, {
  exports: {
    query: runQuery,
    withTransaction: async (callback) => callback({ query: runQuery }),
  },
});

const { deleteDiscussionContribution, getDiscussionDetail } = await import('../src/repositories/discussionRepo.js');
const { getPostDetail, getPostReplies } = await import('../src/repositories/postRepo.js');

test('active-to-removed transition redacts migrated post replies while preserving descendants and normal replies', async () => {
  resetFixtures();
  queryCalls.length = 0;

  const before = await getPostDetail(postId, authorId);
  const initiallyActive = before.replies.find(({ id }) => id === originalReplyId);
  assert.equal(initiallyActive.body, privateRemovedBody);
  assert.equal(initiallyActive.authorName, privateRemovedAuthor);

  const deleted = await deleteDiscussionContribution({
    discussionId,
    contributionId: removedId,
    userId: authorId,
  });
  assert.equal(deleted.success, true);
  assert.equal(rawContributions.find(({ id }) => id === removedId).status, 'removed');
  assert.equal(deleted.contribution.id, removedId);
  assert.equal(deleted.contribution.body, 'Earlier contribution removed');
  assert.equal(deleted.contribution.authorId, null);

  const discussion = await getDiscussionDetail(discussionId, authorId);
  const placeholder = discussion.contributions.find(({ id }) => id === removedId);
  const hiddenPlaceholder = discussion.contributions.find(({ id }) => id === hiddenId);
  const discussionChild = discussion.contributions.find(({ id }) => id === childId);
  assert.equal(placeholder.body, 'Earlier contribution removed');
  assert.equal(placeholder.authorName, null);
  assert.equal(hiddenPlaceholder.body, 'Earlier contribution removed');
  assert.equal(hiddenPlaceholder.authorId, null);
  assert.equal(hiddenPlaceholder.authorUsername, null);
  assert.equal(discussionChild.parentContributionId, removedId);
  assert.equal(discussion.discussion.commentsCount, 2);
  assert.equal(discussion.discussion.contributorsCount, 2);
  assert.equal(discussion.discussion.contributionCount, 2);
  assert.equal(discussion.discussion.contributorCount, 2);
  assert.equal(discussion.discussion.isSaved, true);
  assert.equal(discussion.discussion.saved, true);

  const after = await getPostDetail(postId, authorId);
  const removed = after.replies.find(({ id }) => id === originalReplyId);
  const hidden = after.replies.find(({ id }) => id === hiddenReplyId);
  const active = after.replies.find(({ id }) => id === activeReplyId);
  const child = after.replies.find(({ id }) => id === childReplyId);
  const ordinary = after.replies.find(({ id }) => id === ordinaryReplyId);
  for (const inactive of [removed, hidden]) {
    assert.equal(inactive.body, 'Earlier contribution removed');
    for (const field of [
      'authorId',
      'authorName',
      'authorInitials',
      'authorColor',
      'authorAvatar',
      'authorUsername',
      'authorHeadline',
    ]) {
      const expected = ['authorAvatar', 'authorUsername'].includes(field) ? '' : null;
      assert.equal(inactive[field], expected, `${inactive.id} ${field} is redacted`);
    }
  }
  assert.equal(child.id, childReplyId);
  assert.equal(child.parentReplyId, originalReplyId);
  assert.equal(child.body, 'Visible child reply');
  assert.equal(child.authorName, 'Visible Child Author');
  assert.equal(active.body, 'Visible active migrated reply');
  assert.equal(active.authorUsername, 'active-migrated');
  assert.equal(ordinary.body, 'Unmigrated post reply stays unchanged');
  assert.equal(ordinary.authorUsername, 'ordinary-author');
  assert.equal(after.post.isSaved, true);
  assert.equal(after.post.saved, true);

  const replyEndpoint = await getPostReplies(postId, authorId);
  assert.equal(replyEndpoint.replies.find(({ id }) => id === originalReplyId).body, 'Earlier contribution removed');
  assert.equal(replyEndpoint.replies.find(({ id }) => id === childReplyId).parentReplyId, originalReplyId);

  const serializedPrivateReplies = JSON.stringify([removed, hidden]);
  for (const secret of [
    privateRemovedBody,
    privateRemovedAuthor,
    privateRemovedUsername,
    privateHiddenBody,
    privateHiddenAuthor,
    privateHiddenUsername,
    'private-removed-avatar',
    'private hidden headline',
  ]) {
    assert.equal(serializedPrivateReplies.includes(secret), false, `${secret} must not reach the reader API`);
  }
  const projection = queryCalls.find((sql) => sql.includes('FROM post_replies r JOIN users u'));
  assert.match(projection, /LEFT JOIN discussion_contributions linked_dc/);
  assert.match(projection, /linked_dc\.status IS DISTINCT FROM 'active'/);
  const normalizedProjection = projection.replace(/\s+/g, ' ');
  assert.match(normalizedProjection, /THEN 'Earlier contribution removed' ELSE r\.body END AS body/);
  for (const expression of [
    'r.author_id::text',
    'COALESCE(r.author_name, u.display_name)',
    'COALESCE(r.author_initials, u.initials)',
    'COALESCE(r.author_color, u.avatar_color)',
    'u.avatar',
    'u.username',
  ]) {
    const escapedExpression = expression.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(
      normalizedProjection,
      new RegExp(`CASE WHEN \\(r\\.migrated_to_contribution_id IS NOT NULL AND linked_dc\\.status IS DISTINCT FROM 'active'\\) THEN NULL ELSE ${escapedExpression}`)
    );
  }

  const contributionProjection = queryCalls.find((sql) => (
    sql.includes('FROM discussion_contributions dc')
    && sql.includes('ORDER BY dc.created_at ASC, dc.id ASC')
  ));
  assert.ok(contributionProjection, 'discussion contribution reader query was executed');
  const normalizedContributionProjection = contributionProjection.replace(/\s+/g, ' ');
  assert.match(normalizedContributionProjection, /WHEN dc\.status IN \('removed', 'hidden'\) THEN 'Earlier contribution removed'/);
  for (const field of [
    'dc.author_id::text',
    'COALESCE(dc.author_name, u.display_name)',
    'COALESCE(dc.author_initials, u.initials)',
    'COALESCE(dc.author_color, u.avatar_color)',
    'u.avatar',
    'u.username',
  ]) {
    assert.ok(normalizedContributionProjection.includes(field), `${field} is selected by the actual repository query`);
    assert.match(
      normalizedContributionProjection,
      new RegExp(`WHEN dc\\.status IN \\('removed', 'hidden'\\) THEN NULL ELSE ${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
    );
  }
  assert.ok(queryCalls.some((sql) => sql.includes('FROM saves s')));
  assert.ok(queryCalls.some((sql) => sql.includes('SET status = \'removed\'')));
});

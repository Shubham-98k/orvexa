import { query, withTransaction } from '../db/client.js';
import { accessibleContentSql, authorizeCircleContentSql } from '../repositories/contentAccess.js';
import {
  migratedReplyContributionJoinSql,
  migratedReplyIsAvailableSql,
} from '../repositories/migratedReplyPrivacy.js';
import { getAvailableSourceSnapshotMetrics } from '../repositories/sourceSnapshotMetrics.js';
import { runZeroCostAnalysis } from '../services/analysisPipelineService.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pageValue = (value, fallback, maximum) => Math.min(
  maximum,
  Math.max(1, Number.parseInt(value, 10) || fallback)
);
const articleSelect = (alias = 'k') => `
  ${alias}.id::text AS "id",
  ${alias}.author_id::text AS "authorId",
  COALESCE(${alias}.author_name, u.display_name) AS "authorName",
  COALESCE(${alias}.author_initials, u.initials) AS "authorInitials",
  COALESCE(${alias}.author_color, u.avatar_color) AS "authorColor",
  u.username AS "authorUsername",
  ${alias}.circle_id::text AS "circleId",
  ${alias}.visibility, ${alias}.title, ${alias}.subtitle, ${alias}.summary,
  ${alias}.content, ${alias}.body, ${alias}.cover_image AS "coverImage",
  ${alias}.format, ${alias}.category, ${alias}.topics, ${alias}.tags,
  ${alias}.read_time AS "readTime",
  ${alias}.reading_time_minutes AS "readingTimeMinutes",
  jsonb_build_object(
    'type', ${alias}.origin_type,
    'postId', ${alias}.origin_post_id::text,
    'discussionId', ${alias}.origin_discussion_id::text,
    'circleId', ${alias}.origin_circle_id::text
  ) AS origin,
  ${alias}.source AS source,
  ${alias}.source_snapshot_id::text AS "sourceSnapshotId",
  ${alias}.source_references AS "sourceReferences",
  ${alias}.contributors_credited AS "contributorsCredited",
  ${alias}.external_references AS "references",
  ${alias}.ai_assisted AS "aiAssisted", ${alias}.ai_disclosure AS "aiDisclosure",
  ${alias}.status,
  GREATEST(${alias}.helpful_votes, (
    SELECT COUNT(*)::int FROM knowledge_helpful_votes hv WHERE hv.article_id = ${alias}.id
  )) AS "helpfulCount",
  (SELECT ARRAY_AGG(hv.user_id::text) FROM knowledge_helpful_votes hv
   WHERE hv.article_id = ${alias}.id) AS "helpfulVoters",
  ${alias}.save_count AS "savesCount",
  ${alias}.version AS version,
  ${alias}.published_at AS "publishedAt",
  ${alias}.created_at AS "createdAt",
  ${alias}.updated_at AS "updatedAt"`;
const articleFrom = `FROM knowledge_articles k JOIN users u ON u.id = k.author_id`;
const draftSelect = `
  d.id::text AS "id", d.author_id::text AS "authorId",
  d.circle_id::text AS "circleId", d.visibility, d.title, d.subtitle, d.summary,
  d.format, d.category, d.topics, d.tags, d.cover_image AS "coverImage",
  d.body, d.outline,
  jsonb_build_object(
    'type', d.source_type,
    'postId', CASE WHEN d.source_type = 'post' THEN d.source_id::text ELSE NULL END,
    'discussionId', CASE WHEN d.source_type = 'discussion' THEN d.source_id::text ELSE NULL END,
    'circleId', COALESCE(d.origin_circle_id, d.circle_id)::text
  ) AS origin,
  d.source_id::text AS "sourceId",
  d.source_snapshot_id::text AS "sourceSnapshotId",
  d.source_analysis_id::text AS "sourceAnalysisId",
  d.use_source_context AS "useSourceContext",
  d.source_references AS "sourceReferences",
  d.ai_assisted AS "aiAssisted", d.ai_disclosure AS "aiDisclosure",
  d.version_number AS "versionNumber",
  d.published_article_id::text AS "publishedArticleId", d.status,
  d.created_at AS "createdAt", d.updated_at AS "updatedAt"`;

const addExcerpt = (article) => ({
  ...article,
  excerpt: article.summary || (article.content ? `${article.content.slice(0, 160)}...` : ''),
  saveCount: article.savesCount || 0,
  helpfulVotes: article.helpfulCount || 0,
});

const sourceReferenceUnavailableNotice = 'Source contribution is unavailable or removed.';
const sourcePreviewUnavailable = 'Earlier contribution removed';

const redactUnavailableSourceItem = (item) => {
  const redacted = { ...item };
  for (const key of Object.keys(redacted)) {
    const normalizedKey = key.toLowerCase();
    if (/author|avatar|username|initials/i.test(key) || normalizedKey === 'color') {
      redacted[key] = null;
    }
    if (/body|content|text|quote|preview|excerpt|snippet|label|summary|title/i.test(key)) {
      redacted[key] = key === 'label' ? sourcePreviewUnavailable : '';
    }
  }
  return {
    ...redacted,
    contentPreview: sourcePreviewUnavailable,
    previewText: sourcePreviewUnavailable,
    quoteText: sourcePreviewUnavailable,
    isAvailable: false,
    unavailableNotice: sourceReferenceUnavailableNotice,
  };
};

const sanitizeSourceItems = async (items, viewerId, executeQuery = query) => {
  if (!Array.isArray(items) || !items.length) return [];
  const postReplyIds = [...new Set(items
    .filter((item) => item?.sourceType === 'postReply' && UUID.test(String(item.sourceId || '')))
    .map((item) => String(item.sourceId)))];
  const contributionIds = [...new Set(items
    .filter((item) => item?.sourceType === 'discussionContribution' && UUID.test(String(item.sourceId || '')))
    .map((item) => String(item.sourceId)))];
  const [replies, contributions] = await Promise.all([
    postReplyIds.length
      ? executeQuery(
        `SELECT pr.id::text AS id
         FROM post_replies pr
         JOIN posts p ON p.id = pr.post_id
         ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
         WHERE pr.id = ANY($1::uuid[]) AND p.status = 'published'
           AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}
           AND ${accessibleContentSql('p', 2)}`,
        [postReplyIds, viewerId || null]
      )
      : Promise.resolve({ rows: [] }),
    contributionIds.length
      ? executeQuery(
        `SELECT dc.id::text AS id
         FROM discussion_contributions dc
         JOIN discussions d ON d.id = dc.discussion_id
         WHERE dc.id = ANY($1::uuid[]) AND dc.status = 'active'
           AND ${accessibleContentSql('d', 2)}`,
        [contributionIds, viewerId || null]
      )
      : Promise.resolve({ rows: [] }),
  ]);
  const availableIds = new Set([
    ...replies.rows.map(({ id }) => `postReply:${String(id).toLowerCase()}`),
    ...contributions.rows.map(({ id }) => `discussionContribution:${String(id).toLowerCase()}`),
  ]);
  return items.map((item) => {
    if (!['postReply', 'discussionContribution'].includes(item?.sourceType)) return item;
    const key = `${item.sourceType}:${String(item.sourceId || '').toLowerCase()}`;
    return availableIds.has(key) ? item : redactUnavailableSourceItem(item);
  });
};

const sanitizeSourceReferenceGroups = async (groups, viewerId) => {
  const flattened = groups.flatMap((group) => Array.isArray(group) ? group : []);
  const sanitized = await sanitizeSourceItems(flattened, viewerId);
  let index = 0;
  return groups.map((group) => {
    if (!Array.isArray(group)) return group;
    const safeGroup = sanitized.slice(index, index + group.length);
    index += group.length;
    return safeGroup;
  });
};

const getAccessibleArticle = async (articleId, viewerId, { publishedOnly = false } = {}) => {
  if (!UUID.test(String(articleId || ''))) return null;
  const result = await query(
    `SELECT ${articleSelect()}
     ${articleFrom}
     WHERE k.id = $1 ${publishedOnly ? "AND k.status = 'published'" : ''}
       AND ${accessibleContentSql('k', 2)}`,
    [articleId, viewerId || null]
  );
  if (!result.rows[0]) return null;
  const article = result.rows[0];
  article.sourceReferences = await sanitizeSourceItems(article.sourceReferences, viewerId);
  return addExcerpt(article);
};

const parseContentBlocks = (content) => {
  const blocks = [];
  let paragraph = [];
  const flush = () => {
    const text = paragraph.join('\n').trim();
    if (text) blocks.push({ id: `block-${blocks.length + 1}`, type: 'paragraph', content: text, data: {} });
    paragraph = [];
  };
  for (const line of String(content || '').split(/\r?\n/)) {
    const heading = line.match(/^\s*(#{1,3})\s+(.+?)\s*$/);
    if (heading) {
      flush();
      blocks.push({
        id: `block-${blocks.length + 1}`,
        type: `heading${heading[1].length}`,
        content: heading[2],
        data: {},
      });
    } else if (line.trim()) paragraph.push(line);
    else flush();
  }
  flush();
  return blocks;
};

const presentSnapshot = async (snapshot, viewerId) => {
  if (!snapshot) return snapshot;
  const sourceManifest = await sanitizeSourceItems(snapshot.sourceManifest || [], viewerId);
  const unavailableSources = sourceManifest.some((item) => item.isAvailable === false);
  const metrics = unavailableSources
    ? await getAvailableSourceSnapshotMetrics({
      sourceType: snapshot.sourceType,
      sourceId: snapshot.sourceId,
      snapshotBoundaryTime: snapshot.snapshotBoundaryTime,
      createdAt: snapshot.createdAt,
      viewerId,
      includeReplies: snapshot.selectionCriteria?.includeReplies !== false,
    })
    : null;
  return {
    ...snapshot,
    ...(metrics || {}),
    selectedCount: unavailableSources
      ? sourceManifest.filter((item) => item.isAvailable !== false).length
      : snapshot.selectedCount,
    sourceText: undefined,
    sourceManifest: sourceManifest.map(({ sourceText, ...item }) => item),
  };
};

const createSourceSnapshotSql = async ({ sourceType, sourceId, selectionCriteria = {} }, viewerId) => {
  const includeReplies = selectionCriteria.includeReplies !== false;
  const rootTable = sourceType === 'discussion' ? 'discussions' : 'posts';
  const rootStatus = sourceType === 'discussion'
    ? `d.status NOT IN ('removed', 'closed')`
    : `p.status = 'published'`;
  const rootAlias = sourceType === 'discussion' ? 'd' : 'p';
  const rootCategory = sourceType === 'discussion' ? `${rootAlias}.category` : 'NULL::varchar';
  const rootResult = await query(
    `SELECT ${rootAlias}.id::text AS "id",
            ${rootAlias}.author_id::text AS "authorId",
            COALESCE(${rootAlias}.author_name, u.display_name) AS "authorName",
            COALESCE(${rootAlias}.author_initials, u.initials) AS "authorInitials",
            COALESCE(${rootAlias}.author_color, u.avatar_color) AS "authorColor",
            ${rootAlias}.title, ${rootAlias}.body, ${rootCategory} AS category,
            ${rootAlias}.tags, ${rootAlias}.circle_id::text AS "circleId",
            c.name AS "circleName",
            ${rootAlias}.visibility, ${rootAlias}.created_at AS "createdAt"
     FROM ${rootTable} ${rootAlias}
     JOIN users u ON u.id = ${rootAlias}.author_id
     LEFT JOIN circles c ON c.id = ${rootAlias}.circle_id
     WHERE ${rootAlias}.id = $1 AND ${rootStatus}
       AND ${accessibleContentSql(rootAlias, 2)}`,
    [sourceId, viewerId]
  );
  const sourceRecord = rootResult.rows[0];
  if (!sourceRecord) return null;
  sourceRecord.body = sourceTextOnly(sourceRecord.body);
  const boundary = new Date();
  const rawItems = [];
  let totalEligibleSources = 0;
  if (sourceType === 'discussion') {
    const [count, contributors, records] = await Promise.all([
      query(
        `SELECT COUNT(*)::int AS total FROM discussion_contributions
         WHERE discussion_id = $1 AND status = 'active' AND created_at <= $2`,
        [sourceId, boundary]
      ),
      query(
        `SELECT COUNT(DISTINCT author_id)::int AS total FROM discussion_contributions
         WHERE discussion_id = $1 AND status = 'active' AND created_at <= $2`,
        [sourceId, boundary]
      ),
      query(
        `SELECT dc.id::text AS "sourceId", dc.parent_contribution_id::text AS "parentSourceId",
                dc.author_id::text AS "authorId",
                COALESCE(dc.author_name, u.display_name) AS "authorName",
                COALESCE(dc.author_initials, u.initials) AS "authorInitials",
                COALESCE(dc.author_color, u.avatar_color) AS "authorColor",
                dc.body, dc.votes AS "voteCount", dc.created_at AS "createdAt"
         FROM discussion_contributions dc JOIN users u ON u.id = dc.author_id
         WHERE dc.discussion_id = $1 AND dc.status = 'active' AND dc.created_at <= $2
         ORDER BY dc.created_at, dc.id LIMIT 300`,
        [sourceId, boundary]
      ),
    ]);
    totalEligibleSources = count.rows[0].total;
    for (const contribution of records.rows) {
      rawItems.push({
        ...contribution,
        sourceType: 'discussionContribution',
        fullBody: String(contribution.body || '').slice(0, 1200),
        contentPreview: String(contribution.body || '').slice(0, 200),
      });
    }
    sourceRecord.uniqueContributors = contributors.rows[0].total;
  } else if (sourceType === 'post') {
    const postBody = String(sourceRecord.body || '');
    rawItems.push({
      sourceType: 'post',
      sourceId: sourceRecord.id,
      parentSourceId: null,
      authorId: sourceRecord.authorId,
      authorName: sourceRecord.authorName,
      authorInitials: sourceRecord.authorInitials,
      authorColor: sourceRecord.authorColor,
      body: postBody,
      fullBody: postBody.slice(0, 1200),
      contentPreview: postBody.slice(0, 200),
      voteCount: 0,
      createdAt: sourceRecord.createdAt,
      selectionReason: 'original_post',
    });
    totalEligibleSources = 1;
    let replyRows = [];
    if (includeReplies) {
      const [count, replies] = await Promise.all([
        query(
          `SELECT COUNT(*)::int AS total
           FROM post_replies pr
           ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
           WHERE pr.post_id = $1 AND pr.created_at <= $2
             AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}`,
          [sourceId, boundary]
        ),
        query(
          `SELECT pr.id::text AS "sourceId", pr.parent_reply_id::text AS "parentSourceId",
                  pr.author_id::text AS "authorId",
                  COALESCE(pr.author_name, u.display_name) AS "authorName",
                  COALESCE(pr.author_initials, u.initials) AS "authorInitials",
                  COALESCE(pr.author_color, u.avatar_color) AS "authorColor",
                  pr.body, pr.created_at AS "createdAt"
           FROM post_replies pr JOIN users u ON u.id = pr.author_id
           ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
           WHERE pr.post_id = $1 AND pr.created_at <= $2
             AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}
           ORDER BY pr.created_at, pr.id LIMIT 299`,
          [sourceId, boundary]
        ),
      ]);
      replyRows = replies.rows;
      totalEligibleSources += count.rows[0].total;
      for (const reply of replyRows) {
        rawItems.push({
          ...reply,
          sourceType: 'postReply',
          fullBody: String(reply.body || '').slice(0, 1200),
          contentPreview: String(reply.body || '').slice(0, 200),
          voteCount: 0,
        });
      }
    }
    const contributorResult = includeReplies
      ? await query(
        `SELECT COUNT(DISTINCT pr.author_id)::int AS total,
                BOOL_OR(pr.author_id = $2) AS "sourceAuthorReplied"
         FROM post_replies pr
         ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
         WHERE pr.post_id = $1 AND pr.created_at <= $3
           AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}`,
        [sourceId, sourceRecord.authorId, boundary]
      )
      : { rows: [{ total: 0, sourceAuthorReplied: false }] };
    sourceRecord.uniqueContributors = contributorResult.rows[0].total
      + (contributorResult.rows[0].sourceAuthorReplied ? 0 : 1);
  } else {
    throw new Error(`Unsupported sourceType: ${sourceType}`);
  }
  const sourceTitle = sourceType === 'post'
    ? sourceRecord.title || `${String(sourceRecord.body || '').slice(0, 60)}...`
    : sourceRecord.title;
  const manifest = rawItems.map((item, index) => ({
    sourceType: item.sourceType,
    sourceId: item.sourceId || item.id,
    parentSourceId: item.parentSourceId || null,
    authorId: item.authorId,
    authorName: item.authorName,
    authorInitials: item.authorInitials,
    authorColor: item.authorColor,
    contentPreview: item.contentPreview,
    sourceText: item.fullBody || item.contentPreview || '',
    voteCount: item.voteCount || 0,
    selectionReason: item.selectionReason
      || (item.voteCount > 5 ? 'high_engagement' : index < 20 ? 'representative' : 'chronological_sample'),
    createdAt: item.createdAt,
  }));
  const criteria = {
    includeReplies,
    focus: selectionCriteria.focus || 'all_themes',
    dateRange: selectionCriteria.dateRange || null,
  };
  const inserted = await query(
    `INSERT INTO source_snapshots (
       source_type, source_id, source_title, source_text, source_author_id,
       source_author_name, snapshot_boundary_time, selection_criteria,
       source_manifest, total_eligible_sources, unique_contributors, selected_count, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, 'active')
     RETURNING id::text AS "id", source_type AS "sourceType",
               source_id::text AS "sourceId", source_title AS "sourceTitle",
               source_text AS "sourceText", source_author_id::text AS "sourceAuthorId",
               source_author_name AS "sourceAuthorName",
               snapshot_boundary_time AS "snapshotBoundaryTime",
               selection_criteria AS "selectionCriteria", source_manifest AS "sourceManifest",
               total_eligible_sources AS "totalEligibleSources",
               unique_contributors AS "uniqueContributors", selected_count AS "selectedCount",
               status, created_at AS "createdAt"`,
    [
      sourceType, sourceId, sourceTitle, String(sourceRecord.body || '').slice(0, 1200),
      sourceRecord.authorId, sourceRecord.authorName || '', boundary,
      JSON.stringify(criteria), JSON.stringify(manifest), totalEligibleSources,
      sourceRecord.uniqueContributors || 0, manifest.length,
    ]
  );
  return { snapshot: inserted.rows[0], rawItems, sourceRecord };
};

const createDraftFromSource = async (req, sourceType, sourceId, selectionCriteria) => {
  const source = await createSourceSnapshotSql({ sourceType, sourceId, selectionCriteria }, req.user.id);
  if (!source) return null;
  const analysis = await runZeroCostAnalysis({
    snapshot: source.snapshot,
    rawItems: source.rawItems,
    persistToPostgres: true,
  });
  const root = source.sourceRecord;
  const isCircleOnly = root.visibility === 'circle';
  const title = sourceType === 'post'
    ? root.title || `${String(root.body || '').slice(0, 50)}...`
    : root.title;
  const format = sourceType === 'discussion'
    ? 'synthesis'
    : selectionCriteria.includeReplies !== false && source.snapshot.totalEligibleSources > 1
      ? 'synthesis' : 'freeform';
  const inserted = await query(
    `INSERT INTO knowledge_drafts (
       author_id, circle_id, origin_circle_id, visibility, title, subtitle, summary, format,
       category, topics, body, outline, source_type, source_id,
       source_snapshot_id, source_analysis_id, status, version_number
     )
     VALUES ($1, $2, $3, $4, $5, '', '', $6, $7, $8, '[]'::jsonb, '[]'::jsonb,
             $9, $10, $11, $12, 'active', 1)
     RETURNING id::text AS id`,
    [
      req.user.id, isCircleOnly ? root.circleId : null, root.circleId || null,
      isCircleOnly ? 'circle' : 'public', title, format,
      sourceType === 'post' && root.circleName ? 'Community' : root.category || 'Thinking',
      root.tags || [], sourceType, sourceId, source.snapshot.id, analysis.id,
    ]
  );
  return {
    draft: await draftById(inserted.rows[0].id),
    snapshot: source.snapshot,
    analysis,
  };
};

export const createDraftFromDiscussion = async (req, res, next) => {
  try {
    const { focus = 'all_themes', selectionCriteria = {} } = req.body || {};
    const result = await createDraftFromSource(
      req, 'discussion', req.params.discussionId, { focus, ...selectionCriteria }
    );
    if (!result) return res.status(404).json({ error: 'Discussion not found' });
    res.status(201).json({
      ...result,
      snapshot: await presentSnapshot(result.snapshot, req.user.id),
    });
  } catch (err) {
    next(err);
  }
};

export const createDraftFromPost = async (req, res, next) => {
  try {
    const { includeReplies = true, focus = 'all_themes' } = req.body || {};
    const result = await createDraftFromSource(
      req, 'post', req.params.postId, { includeReplies, focus }
    );
    if (!result) return res.status(404).json({ error: 'Post not found' });
    res.status(201).json({
      ...result,
      snapshot: await presentSnapshot(result.snapshot, req.user.id),
    });
  } catch (err) {
    next(err);
  }
};

export const getArticleSources = async (req, res, next) => {
  try {
    const article = await getAccessibleArticle(req.params.articleId, req.user?.id);
    if (!article) return res.status(404).json({ error: 'Article not found' });
    const references = Array.isArray(article.sourceReferences) ? article.sourceReferences : [];
    const contributionIds = references
      .filter((item) => item.sourceType === 'discussionContribution' && UUID.test(String(item.sourceId || '')))
      .map((item) => item.sourceId);
    const replyIds = references
      .filter((item) => item.sourceType === 'postReply' && UUID.test(String(item.sourceId || '')))
      .map((item) => item.sourceId);
    const [contributions, replies] = await Promise.all([
      contributionIds.length
        ? query(
          `SELECT dc.id::text AS "id", dc.author_id::text AS "authorId",
                  COALESCE(dc.author_name, u.display_name) AS "authorName",
                  COALESCE(dc.author_initials, u.initials) AS "authorInitials",
                  COALESCE(dc.author_color, u.avatar_color) AS "authorColor",
                  dc.body, dc.created_at AS "createdAt", dc.votes
           FROM discussion_contributions dc
           JOIN discussions d ON d.id = dc.discussion_id
           JOIN users u ON u.id = dc.author_id
           WHERE dc.id = ANY($1::uuid[]) AND dc.status = 'active'
             AND ${accessibleContentSql('d', 2)}`,
          [contributionIds, req.user?.id ?? null]
        )
        : Promise.resolve({ rows: [] }),
      replyIds.length
        ? query(
          `SELECT pr.id::text AS "id", pr.author_id::text AS "authorId",
                  COALESCE(pr.author_name, u.display_name) AS "authorName",
                  COALESCE(pr.author_initials, u.initials) AS "authorInitials",
                  COALESCE(pr.author_color, u.avatar_color) AS "authorColor",
                  pr.body, pr.created_at AS "createdAt"
           FROM post_replies pr
           JOIN posts p ON p.id = pr.post_id
           ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
           JOIN users u ON u.id = pr.author_id
           WHERE pr.id = ANY($1::uuid[]) AND p.status = 'published'
             AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}
             AND ${accessibleContentSql('p', 2)}`,
          [replyIds, req.user?.id ?? null]
        )
        : Promise.resolve({ rows: [] }),
    ]);
    const liveById = new Map([
      ...contributions.rows.map((row) => [row.id, { ...row, type: 'contribution' }]),
      ...replies.rows.map((row) => [row.id, { ...row, type: 'reply' }]),
    ]);
    const resolved = references.map((reference) => {
      const live = liveById.get(String(reference.sourceId));
      if (!live) {
        return {
          ...redactUnavailableSourceItem(reference),
          isAvailable: false,
          unavailableNotice: sourceReferenceUnavailableNotice,
        };
      }
      return {
        ...reference,
        isAvailable: true,
        authorName: live.authorName,
        authorInitials: live.authorInitials,
        authorColor: live.authorColor,
        previewText: String(live.body || '').slice(0, 200),
        createdAt: live.createdAt,
      };
    });
    if (!resolved.length && article.origin?.type === 'post' && article.origin.postId) {
      const post = await query(
        `SELECT p.id::text AS id, p.title, p.body,
                COALESCE(p.author_name, u.display_name) AS "authorName",
                COALESCE(p.author_initials, u.initials) AS "authorInitials",
                COALESCE(p.author_color, u.avatar_color) AS "authorColor",
                p.created_at AS "createdAt"
         FROM posts p JOIN users u ON u.id = p.author_id
         WHERE p.id = $1 AND p.status = 'published'
           AND ${accessibleContentSql('p', 2)}`,
        [article.origin.postId, req.user?.id ?? null]
      );
      if (post.rows[0]) {
        const source = post.rows[0];
        resolved.push({
          sourceId: source.id,
          sourceType: 'post',
          isAvailable: true,
          authorName: source.authorName,
          authorInitials: source.authorInitials,
          authorColor: source.authorColor,
          previewText: sourceTextOnly(source.body).slice(0, 200) || source.title || 'Original post content',
          quoteText: sourceTextOnly(source.body).slice(0, 140) || source.title,
          createdAt: source.createdAt,
          role: 'Catalyst / Original Post Author',
        });
      }
    } else if (!resolved.length && article.origin?.type === 'discussion' && article.origin.discussionId) {
      const discussion = await query(
        `SELECT d.id::text AS id, d.title, d.body,
                COALESCE(d.author_name, u.display_name) AS "authorName",
                COALESCE(d.author_initials, u.initials) AS "authorInitials",
                COALESCE(d.author_color, u.avatar_color) AS "authorColor",
                d.created_at AS "createdAt"
         FROM discussions d JOIN users u ON u.id = d.author_id
         WHERE d.id = $1 AND d.status NOT IN ('removed', 'closed')
           AND ${accessibleContentSql('d', 2)}`,
        [article.origin.discussionId, req.user?.id ?? null]
      );
      if (discussion.rows[0]) {
        const source = discussion.rows[0];
        resolved.push({
          sourceId: source.id,
          sourceType: 'discussion',
          isAvailable: true,
          authorName: source.authorName,
          authorInitials: source.authorInitials,
          authorColor: source.authorColor,
          previewText: sourceTextOnly(source.body).slice(0, 200) || source.title || 'Discussion prompt',
          quoteText: sourceTextOnly(source.body).slice(0, 140) || source.title,
          createdAt: source.createdAt,
          role: 'Discussion Catalyst',
        });
      }
    }
    res.json({ sources: resolved });
  } catch (err) {
    next(err);
  }
};

export const updateDraftSources = async (req, res, next) => {
  try {
    const draft = await getDraft(req.params.draftId, req.user.id);
    if (!draft) {
      const exists = await draftById(req.params.draftId);
      if (!exists) return res.status(404).json({ error: 'Draft not found' });
      return res.status(403).json({ error: 'Unauthorized draft modification' });
    }
    if (!draft.sourceSnapshotId) {
      return res.status(400).json({ error: 'This draft does not have an attached source snapshot.' });
    }
    const snapshotResult = await query(
      `SELECT id::text AS "id", source_type AS "sourceType",
              source_id::text AS "sourceId", source_title AS "sourceTitle",
              source_text AS "sourceText", snapshot_boundary_time AS "snapshotBoundaryTime",
              selection_criteria AS "selectionCriteria", source_manifest AS "sourceManifest",
              total_eligible_sources AS "totalEligibleSources",
              unique_contributors AS "uniqueContributors", selected_count AS "selectedCount",
              status, created_at AS "createdAt"
       FROM source_snapshots WHERE id = $1`,
      [draft.sourceSnapshotId]
    );
    const snapshot = snapshotResult.rows[0];
    if (!snapshot) return res.status(404).json({ error: 'Source snapshot not found' });
    const rootTable = snapshot.sourceType === 'discussion' ? 'discussions' : 'posts';
    const rootAlias = snapshot.sourceType === 'discussion' ? 'd' : 'p';
    const rootStatus = snapshot.sourceType === 'discussion'
      ? `d.status NOT IN ('removed', 'closed')`
      : `p.status = 'published'`;
    const accessibleRoot = await query(
      `SELECT ${rootAlias}.id
       FROM ${rootTable} ${rootAlias}
       WHERE ${rootAlias}.id = $1 AND ${rootStatus}
         AND ${accessibleContentSql(rootAlias, 2)}`,
      [snapshot.sourceId, req.user.id]
    );
    if (!accessibleRoot.rowCount) {
      return res.status(403).json({ error: 'The source is no longer available to this account.' });
    }
    const now = new Date();
    const lastBoundary = snapshot.snapshotBoundaryTime || snapshot.createdAt;
    const isDiscussion = snapshot.sourceType === 'discussion';
    const additions = isDiscussion
      ? await query(
        `SELECT dc.id::text AS "sourceId", dc.parent_contribution_id::text AS "parentSourceId",
                dc.author_id::text AS "authorId",
                COALESCE(dc.author_name, u.display_name) AS "authorName",
                COALESCE(dc.author_initials, u.initials) AS "authorInitials",
                COALESCE(dc.author_color, u.avatar_color) AS "authorColor",
                dc.body, dc.votes AS "voteCount", dc.created_at AS "createdAt"
         FROM discussion_contributions dc JOIN users u ON u.id = dc.author_id
         WHERE dc.discussion_id = $1 AND dc.status = 'active'
           AND dc.created_at > $2 AND dc.created_at <= $3
         ORDER BY dc.created_at, dc.id LIMIT 300`,
        [snapshot.sourceId, lastBoundary, now]
      )
      : await query(
        `SELECT pr.id::text AS "sourceId", pr.parent_reply_id::text AS "parentSourceId",
                pr.author_id::text AS "authorId",
                COALESCE(pr.author_name, u.display_name) AS "authorName",
                COALESCE(pr.author_initials, u.initials) AS "authorInitials",
                COALESCE(pr.author_color, u.avatar_color) AS "authorColor",
                pr.body, 0 AS "voteCount", pr.created_at AS "createdAt"
         FROM post_replies pr JOIN users u ON u.id = pr.author_id
         ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
         WHERE pr.post_id = $1 AND pr.created_at > $2 AND pr.created_at <= $3
           AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}
         ORDER BY pr.created_at, pr.id LIMIT 300`,
        [snapshot.sourceId, lastBoundary, now]
      );
    const countResult = isDiscussion
      ? await query(
        `SELECT COUNT(*)::int AS total,
                COUNT(DISTINCT author_id)::int AS contributors
         FROM discussion_contributions
         WHERE discussion_id = $1 AND status = 'active'
           AND created_at > $2 AND created_at <= $3`,
        [snapshot.sourceId, lastBoundary, now]
      )
      : await query(
        `SELECT COUNT(*)::int AS total FROM post_replies pr
         ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
         WHERE pr.post_id = $1 AND pr.created_at > $2 AND pr.created_at <= $3
           AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}`,
        [snapshot.sourceId, lastBoundary, now]
      );
    const newItemsCount = countResult.rows[0].total;
    if (!newItemsCount) {
      return res.json({
        hasNewContributions: false,
        newContributionsCount: 0,
        message: 'No new contributions were added since the last snapshot.',
      });
    }
    const newManifest = additions.rows.map((item) => ({
      sourceType: isDiscussion ? 'discussionContribution' : 'postReply',
      sourceId: item.sourceId,
      parentSourceId: item.parentSourceId,
      authorId: item.authorId,
      authorName: item.authorName,
      authorInitials: item.authorInitials,
      authorColor: item.authorColor,
      contentPreview: String(item.body || '').slice(0, 200),
      sourceText: String(item.body || '').slice(0, 1200),
      voteCount: item.voteCount || 0,
      selectionReason: 'novel',
      createdAt: item.createdAt,
    }));
    const oldManifest = (await sanitizeSourceItems(snapshot.sourceManifest || [], req.user.id))
      .filter((item) => item.isAvailable !== false);
    const rootPost = !isDiscussion ? oldManifest.find((item) => item.sourceType === 'post') : null;
    const otherItems = [
      ...oldManifest.filter((item) => item.sourceType !== 'post'),
      ...newManifest,
    ];
    const maxManifest = 300;
    snapshot.sourceManifest = [
      ...(rootPost ? [rootPost] : []),
      ...otherItems.slice(-(maxManifest - (rootPost ? 1 : 0))),
    ];
    snapshot.selectedCount = snapshot.sourceManifest.length;
    snapshot.totalEligibleSources = (snapshot.totalEligibleSources || 0) + newItemsCount;
    snapshot.snapshotBoundaryTime = now;
    if (isDiscussion) {
      const total = await query(
        `SELECT COUNT(DISTINCT author_id)::int AS contributors
         FROM discussion_contributions
         WHERE discussion_id = $1 AND status = 'active' AND created_at <= $2`,
        [snapshot.sourceId, now]
      );
      snapshot.uniqueContributors = total.rows[0].contributors;
    } else {
      const [replies, rootAuthor] = await Promise.all([
        query(
          `SELECT COUNT(DISTINCT pr.author_id)::int AS contributors
           FROM post_replies pr
           ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
           WHERE pr.post_id = $1 AND pr.created_at <= $2
             AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}`,
          [snapshot.sourceId, now]
        ),
        query('SELECT author_id::text AS id FROM posts WHERE id = $1', [snapshot.sourceId]),
      ]);
      const authorReplied = await query(
        `SELECT EXISTS (SELECT 1 FROM post_replies pr
         ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
         WHERE pr.post_id = $1 AND pr.author_id = $2 AND pr.created_at <= $3
           AND ${migratedReplyIsAvailableSql('pr', 'linked_dc')}) AS exists`,
        [snapshot.sourceId, rootAuthor.rows[0]?.id, now]
      );
      snapshot.uniqueContributors = replies.rows[0].contributors + (authorReplied.rows[0].exists ? 0 : 1);
    }
    await query(
      `UPDATE source_snapshots
       SET source_manifest = $2::jsonb, selected_count = $3,
           total_eligible_sources = $4, unique_contributors = $5,
           snapshot_boundary_time = $6
       WHERE id = $1`,
      [
        snapshot.id, JSON.stringify(snapshot.sourceManifest), snapshot.selectedCount,
        snapshot.totalEligibleSources, snapshot.uniqueContributors, snapshot.snapshotBoundaryTime,
      ]
    );
    const analysis = await runZeroCostAnalysis({
      snapshot,
      rawItems: snapshot.sourceManifest.map((item) => ({
        ...item,
        fullBody: item.sourceText || item.contentPreview || '',
      })),
      persistToPostgres: true,
    });
    await query(
      `UPDATE knowledge_drafts SET source_analysis_id = $3, updated_at = NOW()
       WHERE id = $1 AND author_id = $2`,
      [draft.id, req.user.id, analysis.id]
    );
    res.json({
      hasNewContributions: true,
      newContributionsCount: newItemsCount,
      message: `Incorporated ${newItemsCount} new community contributions into the analysis.`,
      updatedAnalysis: analysis,
      snapshot: await presentSnapshot(snapshot, req.user.id),
    });
  } catch (err) {
    next(err);
  }
};

export const getKnowledgeArticles = async (req, res, next) => {
  try {
    const category = req.query.category;
    const format = req.query.format;
    const topic = req.query.topic;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const sort = req.query.sort || 'newest';
    const mode = req.query.mode;
    const page = pageValue(req.query.page, 1, Number.MAX_SAFE_INTEGER);
    const limit = pageValue(req.query.limit, 12, 50);
    const viewerId = req.user?.id ?? null;
    if (mode === 'following' && !viewerId) {
      return res.status(401).json({
        error: 'Please log in to view knowledge from people you follow.',
        code: 'AUTHENTICATION_REQUIRED',
      });
    }

    const values = [viewerId];
    const where = [`k.status = 'published'`, accessibleContentSql('k', 1)];
    let searchParam = null;
    const bind = (value) => {
      values.push(value);
      return `$${values.length}`;
    };
    if (category && !['All', 'All topics'].includes(category)) where.push(`k.category = ${bind(category)}`);
    if (format && format !== 'All') where.push(`k.format = ${bind(String(format).toLowerCase())}`);
    if (topic) where.push(`${bind(topic)} = ANY(k.topics)`);
    if (search) {
      searchParam = bind(search);
      where.push(`to_tsvector('english', COALESCE(k.title, '') || ' ' || COALESCE(k.subtitle, '') || ' ' || COALESCE(k.summary, '') || ' ' || COALESCE(k.content, '')) @@ websearch_to_tsquery('english', ${searchParam})`);
    }
    if (mode === 'following') {
      where.push(`EXISTS (
        SELECT 1 FROM user_followers f
        WHERE f.follower_id = $1 AND f.following_id = k.author_id
      )`);
    }
    const orderBy = sort === 'Most saved' || sort === 'saved'
      ? 'k.save_count DESC, k.published_at DESC'
      : sort === 'Most helpful' || sort === 'helpful'
        ? 'k.helpful_votes DESC, k.published_at DESC'
        : sort === 'relevance' && search
          ? `ts_rank(to_tsvector('english', COALESCE(k.title, '') || ' ' || COALESCE(k.subtitle, '') || ' ' || COALESCE(k.summary, '') || ' ' || COALESCE(k.content, '')), websearch_to_tsquery('english', ${searchParam})) DESC, k.published_at DESC`
          : 'k.published_at DESC, k.created_at DESC';
    const whereSql = where.join(' AND ');
    const [articles, count] = await Promise.all([
      query(
        `SELECT ${articleSelect()},
                EXISTS (SELECT 1 FROM saves s WHERE s.user_id = $1 AND s.item_type = 'knowledge' AND s.item_id = k.id) AS "isSaved",
                EXISTS (SELECT 1 FROM knowledge_helpful_votes hv WHERE hv.article_id = k.id AND hv.user_id = $1) AS "hasVotedHelpful"
         ${articleFrom}
         WHERE ${whereSql}
         ORDER BY ${orderBy}
         LIMIT ${bind(limit)} OFFSET ${bind((page - 1) * limit)}`,
        values
      ),
      query(
        `SELECT COUNT(*)::int AS total
         FROM knowledge_articles k
         WHERE ${whereSql}`,
        values.slice(0, values.length - 2)
      ),
    ]);
    const total = count.rows[0].total;
    const safeArticles = await sanitizeSourceReferenceGroups(
      articles.rows.map((article) => article.sourceReferences),
      viewerId
    );
    res.json({
      articles: articles.rows.map((article, index) => addExcerpt({
        ...article,
        sourceReferences: safeArticles[index],
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    next(err);
  }
};

export const getKnowledgeById = async (req, res, next) => {
  try {
    const article = await getAccessibleArticle(req.params.articleId, req.user?.id);
    if (!article) return res.status(404).json({ error: 'Article not found' });
    const isAuthor = req.user?.id === article.authorId;
    const isAdmin = req.user?.platformRole === 'admin' || req.user?.role === 'admin';
    if (article.status !== 'published' && !isAuthor && !isAdmin) {
      return res.status(404).json({ error: 'Article is not published' });
    }
    const viewerId = req.user?.id ?? null;
    const [related, moreFromAuthor, origin, circle, state] = await Promise.all([
      query(
        `SELECT k.id::text AS "id", k.title, k.summary,
                k.category, k.format, k.reading_time_minutes AS "readingTimeMinutes",
                k.read_time AS "readTime", COALESCE(k.author_name, u.display_name) AS "authorName",
                COALESCE(k.author_initials, u.initials) AS "authorInitials",
                COALESCE(k.author_color, u.avatar_color) AS "authorColor",
                k.published_at AS "publishedAt"
         FROM knowledge_articles k JOIN users u ON u.id = k.author_id
         WHERE k.id <> $1 AND k.status = 'published'
           AND (k.category = $2 OR k.topics && $3::text[])
           AND ${accessibleContentSql('k', 4)}
         ORDER BY k.published_at DESC LIMIT 3`,
        [article.id, article.category, article.topics || [], viewerId]
      ),
      query(
        `SELECT k.id::text AS "id", k.title, k.summary,
                k.reading_time_minutes AS "readingTimeMinutes", k.read_time AS "readTime",
                k.published_at AS "publishedAt"
         FROM knowledge_articles k
         WHERE k.id <> $1 AND k.author_id = $2 AND k.status = 'published'
           AND ${accessibleContentSql('k', 3)}
         ORDER BY k.published_at DESC LIMIT 3`,
        [article.id, article.authorId, viewerId]
      ),
      article.origin?.type === 'discussion' && article.origin.discussionId
        ? query(
          `SELECT d.id::text AS id, d.title,
                  COALESCE(d.author_name, u.display_name) AS "authorName",
                  d.comments_count AS "contributionCount",
                  d.contributors_count AS "contributorCount", d.circle_id::text AS "circleId"
           FROM discussions d JOIN users u ON u.id = d.author_id
           WHERE d.id = $1 AND ${accessibleContentSql('d', 2)}`,
          [article.origin.discussionId, viewerId]
        )
        : article.origin?.type === 'post' && article.origin.postId
          ? query(
            `SELECT p.id::text AS id, COALESCE(NULLIF(p.title, ''), LEFT(p.body, 70)) AS title,
                    COALESCE(p.author_name, u.display_name) AS "authorName",
                    p.comment_count AS "commentCount", p.circle_id::text AS "circleId"
             FROM posts p JOIN users u ON u.id = p.author_id
             WHERE p.id = $1 AND ${accessibleContentSql('p', 2)}`,
            [article.origin.postId, viewerId]
          )
          : Promise.resolve({ rows: [] }),
      query(
        `SELECT id::text AS "id", name, slug FROM circles
         WHERE id = $1`,
        [article.origin?.circleId || article.circleId || null]
      ),
      viewerId
        ? query(
          `SELECT
             EXISTS (SELECT 1 FROM saves WHERE user_id = $1 AND item_type = 'knowledge' AND item_id = $2) AS "isSaved",
             EXISTS (SELECT 1 FROM knowledge_helpful_votes WHERE user_id = $1 AND article_id = $2) AS "hasVotedHelpful",
             EXISTS (SELECT 1 FROM user_followers WHERE follower_id = $1 AND following_id = $3) AS "isFollowingAuthor"`,
          [viewerId, article.id, article.authorId]
        )
        : Promise.resolve({ rows: [{ isSaved: false, hasVotedHelpful: false, isFollowingAuthor: false }] }),
    ]);
    const originRow = origin.rows[0];
    const originDetails = originRow
      ? {
        type: article.origin.type,
        ...originRow,
      }
      : null;
    res.json({
      article: {
        ...article,
        circleDetails: circle.rows[0] || null,
        isSaved: state.rows[0].isSaved,
        hasVotedHelpful: state.rows[0].hasVotedHelpful,
        isFollowingAuthor: state.rows[0].isFollowingAuthor,
        originDetails,
      },
      relatedArticles: related.rows,
      moreFromAuthor: moreFromAuthor.rows,
    });
  } catch (err) {
    next(err);
  }
};

export const voteHelpful = async (req, res, next) => {
  try {
    const article = await getAccessibleArticle(req.params.articleId, req.user.id);
    if (!article) return res.status(404).json({ error: 'Article not found' });
    const result = await withTransaction(async (client) => {
      await client.query('SELECT id FROM knowledge_articles WHERE id = $1 FOR UPDATE', [article.id]);
      const removed = await client.query(
        `DELETE FROM knowledge_helpful_votes
         WHERE article_id = $1 AND user_id = $2 RETURNING article_id`,
        [article.id, req.user.id]
      );
      const helpful = removed.rowCount === 0;
      if (helpful) {
        await client.query(
          `INSERT INTO knowledge_helpful_votes (article_id, user_id)
           VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [article.id, req.user.id]
        );
      }
      const count = await client.query(
        `UPDATE knowledge_articles SET helpful_votes = (
           SELECT COUNT(*)::int FROM knowledge_helpful_votes WHERE article_id = $1
         ), updated_at = NOW()
         WHERE id = $1 RETURNING helpful_votes AS "helpfulCount"`,
        [article.id]
      );
      return { helpful, helpfulCount: count.rows[0].helpfulCount };
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const saveKnowledge = async (req, res, next) => {
  try {
    const article = await getAccessibleArticle(req.params.articleId, req.user.id);
    if (!article) return res.status(404).json({ error: 'Article not found' });
    const result = await withTransaction(async (client) => {
      await client.query('SELECT id FROM knowledge_articles WHERE id = $1 FOR UPDATE', [article.id]);
      const removed = await client.query(
        `DELETE FROM saves WHERE user_id = $1 AND item_type = 'knowledge' AND item_id = $2
         RETURNING id`,
        [req.user.id, article.id]
      );
      if (removed.rowCount) {
        const count = await client.query(
          `UPDATE knowledge_articles SET save_count = GREATEST(0, (
             SELECT COUNT(*)::int FROM saves WHERE item_type = 'knowledge' AND item_id = $1
           )), updated_at = NOW() WHERE id = $1`,
          [article.id]
        );
        return { saved: false, message: 'Removed from Reading List' };
      }
      await client.query(
        `INSERT INTO saves (user_id, item_type, item_id, title, description, author, category, metadata)
         VALUES ($1, 'knowledge', $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (user_id, item_type, item_id) DO NOTHING`,
        [
          req.user.id, article.id, article.title, article.summary,
          article.authorName, article.category,
          JSON.stringify({ readTime: article.readTime, format: article.format }),
        ]
      );
      await client.query(
        `UPDATE knowledge_articles SET save_count = (
           SELECT COUNT(*)::int FROM saves WHERE item_type = 'knowledge' AND item_id = $1
         ), updated_at = NOW() WHERE id = $1`,
        [article.id]
      );
      return { saved: true, message: 'Saved to your Reading List' };
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const deleteKnowledgeArticle = async (req, res, next) => {
  try {
    const articleId = req.params.articleId;
    if (!UUID.test(articleId)) return res.status(404).json({ error: 'Article not found' });
    const result = await query(
      `UPDATE knowledge_articles SET status = 'archived', updated_at = NOW()
       WHERE id = $1 AND author_id = $2
       RETURNING id`,
      [articleId, req.user.id]
    );
    if (!result.rowCount) {
      const exists = await query('SELECT id FROM knowledge_articles WHERE id = $1', [articleId]);
      if (!exists.rowCount) return res.status(404).json({ error: 'Article not found' });
      return res.status(403).json({ error: 'Unauthorized to delete this knowledge article' });
    }
    res.json({ success: true, message: 'Knowledge article removed successfully' });
  } catch (err) {
    next(err);
  }
};

const getDraft = async (draftId, userId, client = null, lock = false) => {
  if (!UUID.test(String(draftId || ''))) return null;
  const execute = client ? client.query.bind(client) : query;
  const result = await execute(
    `SELECT ${draftSelect}
     FROM knowledge_drafts d
     WHERE d.id = $1 AND d.author_id = $2
     ${lock ? 'FOR UPDATE' : ''}`,
    [draftId, userId]
  );
  const draft = result.rows[0];
  if (!draft) return null;
  draft.sourceReferences = await sanitizeSourceItems(
    draft.sourceReferences,
    userId,
    execute
  );
  return draft;
};

const draftById = async (draftId) => {
  if (!UUID.test(String(draftId || ''))) return null;
  const result = await query(
    `SELECT ${draftSelect} FROM knowledge_drafts d WHERE d.id = $1`,
    [draftId]
  );
  const draft = result.rows[0];
  if (!draft) return null;
  draft.sourceReferences = await sanitizeSourceItems(draft.sourceReferences, draft.authorId);
  return draft;
};

export const createIndependentDraft = async (req, res, next) => {
  try {
    const {
      title, format = 'guide', category = 'Thinking',
      topics = [], circleId, visibility,
    } = req.body || {};
    const access = await authorizeCircleContentSql({
      circleId, userId: req.user.id, contentType: 'knowledge', visibility,
    });
    if (access.error) return res.status(access.status).json({ error: access.error });
    const inserted = await query(
      `INSERT INTO knowledge_drafts (
         author_id, circle_id, visibility, title, format, category, topics,
         body, source_type, status, version_number
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, '[]'::jsonb, 'independent', 'active', 1)
       RETURNING id::text AS id`,
      [
        req.user.id, access.circle?.id || null, access.visibility,
        typeof title === 'string' ? title.trim() : '', format, category, topics,
      ]
    );
    res.status(201).json({ draft: await draftById(inserted.rows[0].id) });
  } catch (err) {
    next(err);
  }
};

export const getUserDrafts = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT ${draftSelect}
       FROM knowledge_drafts d
       WHERE d.author_id = $1 AND d.status = 'active'
       ORDER BY d.updated_at DESC`,
      [req.user.id]
    );
    const safeReferences = await sanitizeSourceReferenceGroups(
      result.rows.map((draft) => draft.sourceReferences),
      req.user.id
    );
    res.json({
      drafts: result.rows.map((draft, index) => ({
        ...draft,
        sourceReferences: safeReferences[index],
      })),
    });
  } catch (err) {
    next(err);
  }
};

export const getDraftById = async (req, res, next) => {
  try {
    const draft = await draftById(req.params.draftId);
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    if (draft.authorId !== req.user.id) return res.status(403).json({ error: 'Unauthorized draft access' });
    const [snapshotResult, analysisResult] = await Promise.all([
      draft.sourceSnapshotId
        ? query(
          `SELECT id::text AS "id", source_type AS "sourceType",
                  source_id::text AS "sourceId", source_title AS "sourceTitle",
                  source_author_id::text AS "sourceAuthorId", source_author_name AS "sourceAuthorName",
                  snapshot_boundary_time AS "snapshotBoundaryTime",
                  selection_criteria AS "selectionCriteria",
                  total_eligible_sources AS "totalEligibleSources",
                  unique_contributors AS "uniqueContributors", selected_count AS "selectedCount",
                  source_manifest AS "sourceManifest", status,
                  created_at AS "createdAt"
           FROM source_snapshots WHERE id = $1`,
          [draft.sourceSnapshotId]
        )
        : Promise.resolve({ rows: [] }),
      draft.sourceAnalysisId
        ? query(
          `SELECT id::text AS "id", snapshot_id::text AS "snapshotId",
                  source_type AS "sourceType", source_id::text AS "sourceId",
                  algorithm_version AS "algorithmVersion", stats, themes,
                  suggested_outline AS "suggestedOutline", status, error,
                  created_at AS "createdAt", updated_at AS "updatedAt"
           FROM source_analyses WHERE id = $1`,
          [draft.sourceAnalysisId]
        )
        : Promise.resolve({ rows: [] }),
    ]);
    let snapshot = snapshotResult.rows[0] || null;
    let containsUnavailableSources = false;
    if (snapshot) {
      const sourceManifest = await sanitizeSourceItems(snapshot.sourceManifest || [], req.user.id);
      containsUnavailableSources = sourceManifest.some((item) => item.isAvailable === false);
      const metrics = await getAvailableSourceSnapshotMetrics({
        sourceType: snapshot.sourceType,
        sourceId: snapshot.sourceId,
        snapshotBoundaryTime: snapshot.snapshotBoundaryTime,
        createdAt: snapshot.createdAt,
        viewerId: req.user.id,
        includeReplies: snapshot.selectionCriteria?.includeReplies !== false,
      });
      const selectedCount = sourceManifest.filter((item) => item.isAvailable !== false).length;
      const snapshotMetricsChanged = (
        snapshot.totalEligibleSources !== metrics.totalEligibleSources
        || snapshot.uniqueContributors !== metrics.uniqueContributors
        || snapshot.selectedCount !== selectedCount
      );
      snapshot = { ...snapshot, ...metrics, selectedCount, sourceManifest };
      if (snapshotMetricsChanged) {
        await query(
          `UPDATE source_snapshots
           SET total_eligible_sources = $2, unique_contributors = $3,
               selected_count = $4
           WHERE id = $1`,
          [
            snapshot.id,
            snapshot.totalEligibleSources,
            snapshot.uniqueContributors,
            snapshot.selectedCount,
          ]
        );
      }
    }
    let analysis = analysisResult.rows[0] || null;
    const analysisStatsChanged = analysis && snapshot && (
      analysis.stats?.totalAnalyzed !== snapshot.totalEligibleSources
      || analysis.stats?.uniqueContributors !== snapshot.uniqueContributors
      || analysis.stats?.sampledCount !== snapshot.selectedCount
    );
    if (analysis && snapshot && (containsUnavailableSources || analysisStatsChanged)) {
      const availableManifest = snapshot.sourceManifest.filter(
        (item) => item.isAvailable !== false
      );
      const refreshedAnalysis = await runZeroCostAnalysis({
        snapshot: { ...snapshot, sourceManifest: availableManifest },
        rawItems: availableManifest.map((item) => ({
          ...item,
          fullBody: item.sourceText || item.contentPreview || '',
        })),
      });
      await query(
        `UPDATE source_analyses
         SET stats = $2::jsonb, themes = $3::jsonb,
             suggested_outline = $4::jsonb, status = $5, updated_at = NOW()
         WHERE id = $1`,
        [
          analysis.id,
          JSON.stringify(refreshedAnalysis.stats),
          JSON.stringify(refreshedAnalysis.themes),
          JSON.stringify(refreshedAnalysis.suggestedOutline),
          refreshedAnalysis.status,
        ]
      );
      analysis = {
        ...analysis,
        stats: refreshedAnalysis.stats,
        themes: refreshedAnalysis.themes,
        suggestedOutline: refreshedAnalysis.suggestedOutline,
        status: refreshedAnalysis.status,
      };
    }
    if (snapshot) {
      snapshot.sourceManifest = snapshot.sourceManifest.map(({ sourceText, ...item }) => item);
    }
    res.json({ draft, snapshot, analysis });
  } catch (err) {
    next(err);
  }
};

export const updateDraft = async (req, res, next) => {
  try {
    const draft = await getDraft(req.params.draftId, req.user.id);
    if (!draft) {
      const exists = await draftById(req.params.draftId);
      if (!exists) return res.status(404).json({ error: 'Draft not found' });
      return res.status(403).json({ error: 'Unauthorized draft modification' });
    }
    const body = req.body || {};
    const updates = new Map();
    const textFields = [
      ['title', 'title', 'Title'],
      ['subtitle', 'subtitle', 'Subtitle'],
      ['summary', 'summary', 'Summary'],
    ];
    for (const [input, column, label] of textFields) {
      if (body[input] === undefined) continue;
      if (typeof body[input] !== 'string') return res.status(400).json({ error: `${label} must be text` });
      updates.set(column, body[input].trim());
    }
    if (body.body !== undefined && Array.isArray(body.body)) {
      const images = body.body.filter((block) => block?.type === 'image');
      if (images.length > 8) return res.status(400).json({ error: 'Articles can contain at most 8 inline images.' });
      if (images.some((block) => typeof block.content !== 'string' || block.content.length > 1_050_000)) {
        return res.status(400).json({ error: 'Each inline image must be uploaded as a compressed JPG, PNG, or WebP under 750 KB.' });
      }
      updates.set('body', JSON.stringify(body.body));
    }
    if (body.outline !== undefined && Array.isArray(body.outline)) {
      const outline = body.outline
        .filter((section) => typeof section?.heading === 'string' && section.heading.trim())
        .map((section, index) => ({ ...section, heading: section.heading.trim(), order: index + 1 }));
      updates.set('outline', JSON.stringify(outline));
    }
    const fields = [
      ['format', 'format'], ['category', 'category'], ['topics', 'topics'],
      ['tags', 'tags'], ['coverImage', 'cover_image'], ['sourceReferences', 'source_references'],
      ['useSourceContext', 'use_source_context'], ['aiAssisted', 'ai_assisted'],
      ['aiDisclosure', 'ai_disclosure'],
    ];
    for (const [input, column] of fields) {
      if (body[input] === undefined) continue;
      const value = input === 'sourceReferences' ? JSON.stringify(body[input])
        : input === 'useSourceContext' || input === 'aiAssisted' ? Boolean(body[input])
          : body[input];
      updates.set(column, value);
    }
    const values = [draft.id, req.user.id];
    const assignments = [];
    for (const [column, value] of updates) {
      values.push(value);
      const placeholder = `$${values.length}`;
      assignments.push(
        column === 'body' || column === 'outline' || column === 'source_references'
          ? `${column} = ${placeholder}::jsonb`
          : `${column} = ${placeholder}`
      );
    }
    const result = await query(
      `UPDATE knowledge_drafts
       SET ${assignments.length ? `${assignments.join(', ')},` : ''}
           version_number = version_number + 1, updated_at = NOW()
       WHERE id = $1 AND author_id = $2
       RETURNING id::text AS id`,
      values
    );
    const updatedDraft = await draftById(result.rows[0].id);
    res.json({ draft: updatedDraft, savedAt: updatedDraft.updatedAt });
  } catch (err) {
    next(err);
  }
};

export const discardDraft = async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE knowledge_drafts SET status = 'discarded', updated_at = NOW()
       WHERE id = $1 AND author_id = $2 RETURNING id`,
      [req.params.draftId, req.user.id]
    );
    if (!result.rowCount) {
      const draft = await draftById(req.params.draftId);
      if (!draft) return res.status(404).json({ error: 'Draft not found' });
      return res.status(403).json({ error: 'Unauthorized draft deletion' });
    }
    res.json({ success: true, message: 'Draft moved to discarded' });
  } catch (err) {
    next(err);
  }
};

export const createArticleEditingDraft = async (req, res, next) => {
  try {
    const article = await getAccessibleArticle(req.params.articleId, req.user.id, { publishedOnly: true });
    if (!article) return res.status(404).json({ error: 'Published Knowledge article not found' });
    if (article.authorId !== req.user.id) return res.status(403).json({ error: 'Only the article author can edit it' });
    const result = await withTransaction(async (client) => {
      await client.query('SELECT id FROM knowledge_articles WHERE id = $1 FOR UPDATE', [article.id]);
      const existing = await client.query(
        `SELECT id::text AS id FROM knowledge_drafts
         WHERE author_id = $1 AND published_article_id = $2 AND status <> 'discarded'
         LIMIT 1`,
        [req.user.id, article.id]
      );
      if (existing.rows[0]) return existing.rows[0].id;
      const latestVersion = await client.query(
        `SELECT outline FROM knowledge_versions WHERE article_id = $1
         ORDER BY version_number DESC LIMIT 1`,
        [article.id]
      );
      const blocks = Array.isArray(article.body) && article.body.length
        ? article.body
        : parseContentBlocks(article.content || '');
      const sourceType = article.origin?.type || 'independent';
      const sourceId = sourceType === 'post' ? article.origin?.postId
        : sourceType === 'discussion' ? article.origin?.discussionId : null;
      const inserted = await client.query(
        `INSERT INTO knowledge_drafts (
           author_id, circle_id, origin_circle_id, visibility, title, subtitle, summary, format,
           category, topics, tags, cover_image, body, outline, source_type, source_id,
           source_snapshot_id, source_references, ai_assisted, ai_disclosure,
           version_number, published_article_id, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb,
                 $14::jsonb, $15, $16, $17, $18::jsonb, $19, $20, $21, $22, 'active')
         RETURNING id::text AS id`,
        [
          article.authorId, article.circleId, article.origin?.circleId || article.circleId,
          article.visibility, article.title,
          article.subtitle || '', article.summary || '', article.format || 'guide',
          article.category || 'Thinking', article.topics || [], article.tags || [],
          article.coverImage || '', JSON.stringify(blocks),
          JSON.stringify(latestVersion.rows[0]?.outline || []), sourceType,
          sourceId || null, article.sourceSnapshotId || null,
          JSON.stringify(article.sourceReferences || []), article.aiAssisted || false,
          article.aiDisclosure || '', article.version || 1, article.id,
        ]
      );
      return inserted.rows[0].id;
    });
    res.json({ draft: await draftById(result) });
  } catch (err) {
    next(err);
  }
};

export const publishDraft = async (req, res, next) => {
  try {
    const draft = await getDraft(req.params.draftId, req.user.id);
    if (!draft) {
      const exists = await draftById(req.params.draftId);
      if (!exists) return res.status(404).json({ error: 'Draft not found' });
      return res.status(403).json({ error: 'Unauthorized publish attempt' });
    }
    const circleAccess = await authorizeCircleContentSql({
      circleId: draft.circleId,
      userId: req.user.id,
      contentType: 'knowledge',
      visibility: draft.visibility,
    });
    if (circleAccess.error) return res.status(circleAccess.status).json({ error: circleAccess.error });
    const title = String(draft.title || '').trim();
    if (!title || ['Untitled Draft', 'Untitled Knowledge Article', 'Untitled Knowledge Draft'].includes(title)) {
      return res.status(400).json({ error: 'Please provide a clear title before publishing.' });
    }
    const blocks = Array.isArray(draft.body) ? draft.body : [];
    if (!blocks.length) return res.status(400).json({ error: 'An article cannot be published with empty content.' });
    const textContent = blocks
      .filter((block) => block.type !== 'image')
      .map((block) => block.content)
      .filter(Boolean)
      .join('\n\n');
    if (!textContent.trim()) return res.status(400).json({ error: 'Add article text before publishing.' });
    const summary = String(draft.summary || '').trim() || textContent.slice(0, 160);
    const sourceType = draft.origin?.type || 'independent';
    const postId = sourceType === 'post' ? draft.origin?.postId : null;
    const discussionId = sourceType === 'discussion' ? draft.origin?.discussionId : null;
    const sourceCircleId = draft.origin?.circleId || draft.circleId || null;
    const source = sourceType === 'discussion'
      ? 'Developed from an Idea'
      : sourceType === 'post' ? 'Developed from a Post' : 'Independent article';
    const wordCount = `${textContent} ${summary}`.trim().split(/\s+/).filter(Boolean).length;
    const minutes = Math.max(1, Math.ceil(wordCount / 200));

    const articleId = await withTransaction(async (client) => {
      const lockedDraft = await client.query(
        `SELECT id::text AS id, published_article_id::text AS "publishedArticleId"
         FROM knowledge_drafts
         WHERE id = $1 AND author_id = $2 FOR UPDATE`,
        [draft.id, req.user.id]
      );
      if (!lockedDraft.rows[0]) return null;
      let id = lockedDraft.rows[0].publishedArticleId;
      if (id) {
        const updated = await client.query(
          `UPDATE knowledge_articles AS k
           SET circle_id = $2, visibility = $3, title = $4, subtitle = $5,
               summary = $6, content = $7, body = $8::jsonb, cover_image = $9,
               format = $10, category = $11, topics = $12, tags = $13,
               read_time = $14, reading_time_minutes = $15,
               origin_type = $16, origin_post_id = $17, origin_discussion_id = $18,
               origin_circle_id = $19, source = $20, source_snapshot_id = $21,
               source_references = $22::jsonb, ai_assisted = $23, ai_disclosure = $24,
               status = 'published', version = k.version + 1,
               published_at = NOW(), updated_at = NOW()
           WHERE k.id = $1 AND k.author_id = $25
           RETURNING k.id::text AS id, k.version`,
          [
            id, circleAccess.circle?.id || null, circleAccess.visibility, title,
            draft.subtitle || '', summary, textContent, JSON.stringify(blocks),
            draft.coverImage || '', draft.format || 'guide', draft.category || 'Thinking',
            draft.topics || [], draft.tags || [], `${minutes} min read`, minutes,
            sourceType, postId, discussionId, sourceCircleId, source,
            draft.sourceSnapshotId || null, JSON.stringify(draft.sourceReferences || []),
            Boolean(draft.aiAssisted), draft.aiDisclosure || '', req.user.id,
          ]
        );
        if (!updated.rowCount) id = null;
      }
      if (!id) {
        const inserted = await client.query(
          `INSERT INTO knowledge_articles (
             author_id, author_name, author_initials, author_color, circle_id, visibility,
             title, subtitle, summary, content, body, cover_image, format, category,
             topics, tags, read_time, reading_time_minutes, origin_type, origin_post_id,
             origin_discussion_id, origin_circle_id, source, source_snapshot_id,
             source_references, ai_assisted, ai_disclosure, status, version, published_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12,
                   $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24,
                   $25::jsonb, $26, $27, 'published', 2, NOW())
           RETURNING id::text AS id, version`,
          [
            req.user.id, req.user.displayName, req.user.initials, req.user.avatarColor,
            circleAccess.circle?.id || null, circleAccess.visibility, title,
            draft.subtitle || '', summary, textContent, JSON.stringify(blocks),
            draft.coverImage || '', draft.format || 'guide', draft.category || 'Thinking',
            draft.topics || [], draft.tags || [], `${minutes} min read`, minutes,
            sourceType, postId, discussionId, sourceCircleId, source,
            draft.sourceSnapshotId || null, JSON.stringify(draft.sourceReferences || []),
            Boolean(draft.aiAssisted), draft.aiDisclosure || '',
          ]
        );
        id = inserted.rows[0].id;
      }
      const current = await client.query(
        'SELECT version FROM knowledge_articles WHERE id = $1',
        [id]
      );
      const versionNumber = current.rows[0].version;
      await client.query(
        `UPDATE knowledge_drafts
         SET status = 'published', published_article_id = $3, updated_at = NOW()
         WHERE id = $1 AND author_id = $2`,
        [draft.id, req.user.id, id]
      );
      await client.query(
        `INSERT INTO knowledge_versions (
           draft_id, article_id, version_number, title, subtitle, summary,
           body, outline, source_references, change_summary, author_id,
           is_published_snapshot
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb,
                 'Published version checkpoint', $10, TRUE)`,
        [
          draft.id, id, versionNumber, title, draft.subtitle || '', summary,
          JSON.stringify(blocks), JSON.stringify(draft.outline || []),
          JSON.stringify(draft.sourceReferences || []), req.user.id,
        ]
      );
      return id;
    });
    if (!articleId) return res.status(404).json({ error: 'Draft not found' });
    const article = await getAccessibleArticle(articleId, req.user.id);
    res.status(200).json({ success: true, message: 'Article published successfully', article });
  } catch (err) {
    next(err);
  }
};

export const createKnowledge = async (req, res, next) => {
  try {
    const {
      title, subtitle, summary, content, category, readTime, source,
      sourceDiscussionId, references, body, coverImage, circleId, visibility,
    } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Title is required' });
    const circleAccess = await authorizeCircleContentSql({
      circleId, userId: req.user.id, contentType: 'knowledge', visibility,
    });
    if (circleAccess.error) return res.status(circleAccess.status).json({ error: circleAccess.error });
    let text = typeof content === 'string' ? content.trim() : '';
    const blocks = Array.isArray(body) && body.length ? body : parseContentBlocks(text);
    if (!text && blocks.length) {
      text = blocks.filter((block) => block.type !== 'image').map((block) => block.content || '').filter(Boolean).join('\n\n');
    }
    const articleTitle = String(title).trim();
    const articleSummary = String(summary || content || '').slice(0, 160).trim();
    const minutes = Math.max(1, Math.ceil(`${text} ${articleSummary}`.trim().split(/\s+/).filter(Boolean).length / 200));
    const result = await query(
      `      INSERT INTO knowledge_articles (
         author_id, author_name, author_initials, author_color, circle_id, visibility,
         title, subtitle, summary, content, body, cover_image, category, read_time,
         reading_time_minutes, origin_type, origin_discussion_id, source,
         external_references, status, published_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12,
               $13, $14, $15, $16, $17, $18, $19::jsonb, 'published', NOW())
       RETURNING id::text AS "id", author_id::text AS "authorId",
                 author_name AS "authorName", author_initials AS "authorInitials",
                 author_color AS "authorColor", circle_id::text AS "circleId",
                 visibility, title, subtitle, summary, content, body, cover_image AS "coverImage",
                 format, category, topics, tags, read_time AS "readTime",
                 reading_time_minutes AS "readingTimeMinutes", status,
                 published_at AS "publishedAt", created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        req.user.id, req.user.displayName, req.user.initials, req.user.avatarColor,
        circleAccess.circle?.id || null, circleAccess.visibility, articleTitle,
        subtitle || '', articleSummary, text, JSON.stringify(blocks), coverImage || '',
        category || 'Thinking', `${minutes} min read`, minutes,
        sourceDiscussionId ? 'discussion' : 'independent',
        sourceDiscussionId || null, source || (sourceDiscussionId ? 'Developed from an Idea' : 'Independent article'),
        JSON.stringify(Array.isArray(references) ? references : []),
      ]
    );
    res.status(201).json({ article: addExcerpt(result.rows[0]) });
  } catch (err) {
    next(err);
  }
};

export const getArticleVersions = async (req, res, next) => {
  try {
    const article = await getAccessibleArticle(req.params.articleId, req.user?.id);
    if (!article) return res.status(404).json({ error: 'Article not found' });
    const versions = await query(
      `SELECT id::text AS "id",
              version_number AS "versionNumber", title, change_summary AS "changeSummary",
              is_published_snapshot AS "isPublishedSnapshot",
              created_at AS "createdAt", author_id::text AS "authorId"
       FROM knowledge_versions WHERE article_id = $1
       ORDER BY version_number DESC`,
      [article.id]
    );
    res.json({ versions: versions.rows });
  } catch (err) {
    next(err);
  }
};

export const restoreArticleVersion = async (req, res, next) => {
  try {
    const { articleId, versionId } = req.params;
    if (!UUID.test(articleId) || !UUID.test(versionId)) return res.status(404).json({ error: 'Version record not found' });
    const result = await withTransaction(async (client) => {
      const found = await client.query(
        `SELECT id::text AS "id", author_id::text AS "authorId", title, subtitle,
                summary, content, body, source_references AS "sourceReferences",
                version
         FROM knowledge_articles WHERE id = $1 FOR UPDATE`,
        [articleId]
      );
      const article = found.rows[0];
      if (!article) return { error: 'Article not found', status: 404 };
      if (article.authorId !== req.user.id) return { error: 'Unauthorized to restore version', status: 403 };
      const versionResult = await client.query(
        `SELECT version_number AS "versionNumber", title, subtitle, summary,
                body, source_references AS "sourceReferences"
         FROM knowledge_versions WHERE id = $1 AND article_id = $2`,
        [versionId, articleId]
      );
      const version = versionResult.rows[0];
      if (!version) return { error: 'Version record not found', status: 404 };
      const sourceReferences = await sanitizeSourceItems(
        version.sourceReferences,
        req.user.id,
        client.query.bind(client)
      );
      const body = version.body || [];
      const content = body.filter((block) => block.type !== 'image').map((block) => block.content || '').filter(Boolean).join('\n\n');
      const updated = await client.query(
        `UPDATE knowledge_articles AS k SET title = $2, subtitle = $3, summary = $4,
                content = $5, body = $6::jsonb, source_references = $7::jsonb,
                version = version + 1, updated_at = NOW()
         FROM users u
         WHERE k.id = $1 AND u.id = k.author_id
         RETURNING ${articleSelect()}`,
        [
          articleId, version.title, version.subtitle || '', version.summary || '',
          content, JSON.stringify(body), JSON.stringify(sourceReferences || []),
        ]
      );
      const updatedArticle = addExcerpt(updated.rows[0]);
      await client.query(
        `INSERT INTO knowledge_versions (
           article_id, version_number, title, subtitle, summary, body, source_references,
           change_summary, author_id, is_published_snapshot
         )
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, TRUE)`,
        [
          articleId, updatedArticle.version, updatedArticle.title, updatedArticle.subtitle,
          updatedArticle.summary, JSON.stringify(updatedArticle.body || []),
          JSON.stringify(updatedArticle.sourceReferences || []),
          `Restored to version ${version.versionNumber}`, req.user.id,
        ]
      );
      return { article: updatedArticle, versionNumber: version.versionNumber };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json({
      success: true,
      message: `Successfully restored article to version ${result.versionNumber}`,
      article: result.article,
    });
  } catch (err) {
    next(err);
  }
};

export const updateKnowledgeArticle = async (req, res, next) => {
  try {
    const article = await getAccessibleArticle(req.params.articleId, req.user.id);
    if (!article) return res.status(404).json({ error: 'Knowledge article not found' });
    if (article.authorId !== req.user.id) return res.status(403).json({ error: 'Unauthorized to edit this article' });
    const { title, summary, content, coverImage, category } = req.body || {};
    const result = await query(
      `UPDATE knowledge_articles AS k
       SET title = COALESCE($2, k.title),
           summary = COALESCE($3, k.summary),
           content = COALESCE($4, k.content),
           cover_image = COALESCE($5, k.cover_image),
           category = COALESCE($6, k.category),
           updated_at = NOW()
       FROM users u
       WHERE k.id = $1 AND u.id = k.author_id
       RETURNING ${articleSelect()}`,
      [
        article.id,
        title === undefined ? null : String(title).trim(),
        summary === undefined ? null : String(summary).trim(),
        content === undefined ? null : String(content).trim(),
        coverImage === undefined ? null : coverImage ? String(coverImage).trim() : '',
        category === undefined ? null : category,
      ]
    );
    res.json({ success: true, article: addExcerpt(result.rows[0]) });
  } catch (err) {
    next(err);
  }
};

// Keep Base64 payloads and internal object references out of AI and citation excerpts.
function sourceTextOnly(text) {
  return String(text || '').replace(/!\[([^\]]*)\]\((?:data:image\/|\/media\/)[^)]+\)/gi, '$1');
}

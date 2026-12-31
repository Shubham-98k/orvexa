import { query } from '../db/client.js';
import { accessibleContentSql } from './contentAccess.js';

const feedStatements = {
  post: {
    table: 'posts',
    alias: 'p',
    status: `p.status = 'published'`,
    fields: `
      p.id::text AS "id",
      p.author_id::text AS "authorId", u.display_name AS "authorName",
      u.initials AS "authorInitials", u.avatar_color AS "authorColor",
      u.avatar AS "authorAvatar", u.username AS "authorUsername",
      p.circle_id::text AS "circleId", c.name AS "circleName",
      p.title, p.body, p.image_url AS "imageUrl", p.tags, p.visibility,
      p.status, p.like_count AS "likeCount", p.comment_count AS "commentsCount",
      p.save_count AS "savesCount", p.created_at AS "createdAt",
      EXISTS (SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = $1) AS "viewerLiked"
    `,
    sortColumn: 'p.created_at',
  },
  discussion: {
    table: 'discussions',
    alias: 'd',
    status: `d.status NOT IN ('removed', 'closed')`,
    fields: `
      d.id::text AS "id",
      d.author_id::text AS "authorId", u.display_name AS "authorName",
      u.initials AS "authorInitials", u.avatar_color AS "authorColor",
      u.avatar AS "authorAvatar", u.username AS "authorUsername",
      d.circle_id::text AS "circleId", c.name AS "circleName",
      d.title, d.body, d.image_url AS "imageUrl", d.category, d.tags, d.visibility,
      d.status, d.votes, d.comments_count AS "commentsCount",
      d.contributors_count AS "contributorsCount", d.created_at AS "createdAt",
      COALESCE((SELECT direction FROM discussion_votes dv WHERE dv.discussion_id = d.id AND dv.user_id = $1), 0) AS "viewerVote"
    `,
    sortColumn: 'd.created_at',
  },
  knowledge: {
    table: 'knowledge_articles',
    alias: 'k',
    status: `k.status = 'published'`,
    fields: `
      k.id::text AS "id",
      k.author_id::text AS "authorId", u.display_name AS "authorName",
      u.initials AS "authorInitials", u.avatar_color AS "authorColor",
      u.avatar AS "authorAvatar", u.username AS "authorUsername",
      k.circle_id::text AS "circleId", c.name AS "circleName",
      k.title, k.subtitle, k.summary, k.content, k.body,
      k.cover_image AS "coverImage", k.format, k.category, k.topics, k.tags,
      k.visibility, k.status, k.read_time AS "readTime",
      k.reading_time_minutes AS "readTimeMinutes",
      (SELECT COUNT(*)::int FROM visible_knowledge_comments kc WHERE kc.article_id = k.id) AS "commentCount", k.helpful_votes AS "helpfulCount", k.save_count AS "savesCount",
      k.published_at AS "createdAt",
      EXISTS (
        SELECT 1 FROM knowledge_helpful_votes khv
        WHERE khv.article_id = k.id AND khv.user_id = $1
      ) AS "viewerVotedHelpful"
    `,
    sortColumn: 'k.published_at',
  },
};

export const getFollowedUserIds = async (userId) => {
  const result = await query(
    'SELECT following_id::text AS id FROM user_followers WHERE follower_id = $1',
    [userId]
  );
  return result.rows.map(({ id }) => id);
};

export const getFeedContent = async (type, viewerId, { authorIds = null, limit }) => {
  const statement = feedStatements[type];
  if (!statement) throw new Error(`Unsupported feed content type: ${type}`);

  const authorFilter = authorIds ? `AND ${statement.alias}.author_id = ANY($2::uuid[])` : '';
  const limitParameter = authorIds ? '$3' : '$2';
  const params = authorIds ? [viewerId, authorIds, limit] : [viewerId, limit];
  const result = await query(
    `SELECT ${statement.fields}
     FROM ${statement.table} ${statement.alias}
     JOIN users u ON u.id = ${statement.alias}.author_id
     LEFT JOIN circles c ON c.id = ${statement.alias}.circle_id
     WHERE ${statement.status}
       AND ${accessibleContentSql(statement.alias, 1)}
       ${authorFilter}
     ORDER BY ${statement.sortColumn} DESC, ${statement.alias}.id DESC
     LIMIT ${limitParameter}`,
    params
  );

  return result.rows.map((row) => ({
    ...row,
    ...(type === 'post' ? { likes: row.viewerLiked ? [viewerId] : [] } : {}),
    ...(type === 'discussion' ? { voters: row.viewerVote === 1 ? [viewerId] : [] } : {}),
    ...(type === 'knowledge' ? { helpfulVoters: row.viewerVotedHelpful ? [viewerId] : [] } : {}),
  }));
};

export const getFeedItemExtras = async (items, viewerId) => {
  if (!items.length) return items;

  const postIds = items.filter(({ type }) => type === 'post').map(({ id }) => id);
  const discussionIds = items.filter(({ type }) => type === 'discussion').map(({ id }) => id);
  const itemIds = items.map(({ id }) => id);
  const authorIds = [...new Set(items.map(({ authorId }) => authorId).filter(Boolean))];
  const [replyCounts, contributionCounts, saves, authors] = await Promise.all([
    postIds.length
      ? query(
        `SELECT post_id::text AS id, COUNT(*)::int AS count
         FROM visible_post_replies WHERE post_id = ANY($1::uuid[])
         GROUP BY post_id`,
        [postIds]
      )
      : { rows: [] },
    discussionIds.length
      ? query(
        `SELECT discussion_id::text AS id, COUNT(*)::int AS count
         FROM discussion_contributions
         WHERE discussion_id = ANY($1::uuid[]) AND status = 'active'
         GROUP BY discussion_id`,
        [discussionIds]
      )
      : { rows: [] },
    viewerId
      ? query(
        `SELECT item_type AS type, item_id::text AS id
         FROM saves
         WHERE user_id = $1 AND item_id = ANY($2::uuid[])`,
        [viewerId, itemIds]
      )
      : { rows: [] },
    authorIds.length
      ? query(
        `SELECT id::text AS id, avatar, username
         FROM users WHERE id = ANY($1::uuid[])`,
        [authorIds]
      )
      : { rows: [] },
  ]);
  const replyCountById = new Map(replyCounts.rows.map(({ id, count }) => [id, count]));
  const contributionCountById = new Map(contributionCounts.rows.map(({ id, count }) => [id, count]));
  const saved = new Set(saves.rows.map(({ type, id }) => `${type}:${id}`));
  const authorById = new Map(authors.rows.map((author) => [author.id, author]));

  return items.map((item) => {
    const author = authorById.get(item.authorId);
    const updated = {
      ...item,
      isSaved: saved.has(`${item.type}:${item.id}`),
      saved: saved.has(`${item.type}:${item.id}`),
      author: {
        id: item.authorId,
        displayName: item.authorName,
        initials: item.authorInitials,
        color: item.authorColor,
        avatar: author?.avatar || '',
        username: author?.username || '',
      },
      authorAvatar: author?.avatar || '',
      authorUsername: author?.username || '',
    };
    if (item.type === 'post') {
      const count = replyCountById.get(item.id) ?? 0;
      updated.commentCount = count;
      updated.commentsCount = count;
      updated.engagement = { ...updated.engagement, commentCount: count };
    } else if (item.type === 'discussion') {
      const count = contributionCountById.get(item.id) ?? 0;
      updated.contributionCount = count;
      updated.commentsCount = count;
      updated.engagement = { ...updated.engagement, contributionCount: count };
    }
    return updated;
  });
};

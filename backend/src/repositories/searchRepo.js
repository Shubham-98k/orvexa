import { query } from '../db/client.js';
import { accessibleContentSql } from './contentAccess.js';
import { searchUsers, countSearchUsers } from './userRepo.js';

const containsTerm = (column) => `position(lower($1) IN lower(COALESCE(${column}, ''))) > 0`;

export const globalSearch = async (term, viewerId) => {
  const [posts, discussions, knowledge, circles, users] = await Promise.all([
    query(
      `SELECT p.id::text AS "id",
              p.author_id::text AS "authorId", u.display_name AS "authorName",
              u.initials AS "authorInitials", u.avatar_color AS "authorColor",
              p.circle_id::text AS "circleId", c.name AS "circleName",
              p.title, p.body, p.image_url AS "imageUrl", p.tags, p.visibility,
              p.status, p.like_count AS "likeCount", p.created_at AS "createdAt",
              p.updated_at AS "updatedAt"
       FROM posts p
       JOIN users u ON u.id = p.author_id
       LEFT JOIN circles c ON c.id = p.circle_id
       WHERE p.status = 'published'
         AND (${containsTerm('p.title')} OR ${containsTerm('p.body')}
              OR ${containsTerm("array_to_string(p.tags, ' ')")})
         AND ${accessibleContentSql('p', 2)}
       ORDER BY p.created_at DESC
       LIMIT 6`,
      [term, viewerId]
    ),
    query(
      `SELECT d.id::text AS "id",
              d.author_id::text AS "authorId", u.display_name AS "authorName",
              u.initials AS "authorInitials", u.avatar_color AS "authorColor",
              d.circle_id::text AS "circleId", c.name AS "circleName",
              d.title, d.body, d.image_url AS "imageUrl", d.category, d.tags,
              d.visibility, d.status, d.votes, d.comments_count AS "commentsCount",
              d.created_at AS "createdAt", d.updated_at AS "updatedAt"
       FROM discussions d
       JOIN users u ON u.id = d.author_id
       LEFT JOIN circles c ON c.id = d.circle_id
       WHERE d.status NOT IN ('removed', 'closed')
         AND (${containsTerm('d.title')} OR ${containsTerm('d.body')}
              OR ${containsTerm("array_to_string(d.tags, ' ')")})
         AND ${accessibleContentSql('d', 2)}
       ORDER BY d.created_at DESC
       LIMIT 6`,
      [term, viewerId]
    ),
    query(
      `SELECT k.id::text AS "id",
              k.author_id::text AS "authorId", u.display_name AS "authorName",
              u.initials AS "authorInitials", u.avatar_color AS "authorColor",
              k.circle_id::text AS "circleId", c.name AS "circleName",
              k.title, k.subtitle, k.summary, k.body, k.cover_image AS "coverImage",
              k.category, k.tags, k.visibility, k.status, k.format,
              k.published_at AS "publishedAt", k.created_at AS "createdAt",
              k.updated_at AS "updatedAt"
       FROM knowledge_articles k
       JOIN users u ON u.id = k.author_id
       LEFT JOIN circles c ON c.id = k.circle_id
       WHERE k.status = 'published'
         AND (${containsTerm('k.title')} OR ${containsTerm('k.summary')}
              OR ${containsTerm('k.category')})
         AND ${accessibleContentSql('k', 2)}
       ORDER BY k.published_at DESC, k.created_at DESC
       LIMIT 6`,
      [term, viewerId]
    ),
    query(
      `SELECT c.id::text AS "id", c.name, c.slug,
              c.description, c.icon, c.category, c.tags, c.avatar,
              c.cover_image AS "coverImage", c.visibility, c.status,
              c.members_count AS "membersCount", c.created_at AS "createdAt",
              c.updated_at AS "updatedAt"
       FROM circles c
       WHERE c.status = 'active'
         AND (${containsTerm('c.name')} OR ${containsTerm('c.description')})
         AND (
           c.visibility = 'public'
           OR EXISTS (
             SELECT 1 FROM circle_memberships cm
             WHERE cm.circle_id = c.id AND cm.user_id = $2 AND cm.status = 'active'
           )
           OR c.owner_id = $2
         )
       ORDER BY c.updated_at DESC
       LIMIT 6`,
      [term, viewerId]
    ),
    searchUsers({ searchText: term, viewerId, limit: 6, offset: 0 }),
  ]);

  return {
    posts: posts.rows,
    discussions: discussions.rows,
    knowledge: knowledge.rows,
    circles: circles.rows,
    users,
  };
};

export const typedSearch = async ({
  term,
  type,
  viewerId,
  page,
  limit,
}) => {
  const offset = (page - 1) * limit;

  // USER SEARCH
  if (type === 'users') {
    const [items, total] = await Promise.all([
      searchUsers({
        searchText: term,
        viewerId,
        limit,
        offset,
      }),
      countSearchUsers({
        searchText: term,
        viewerId,
      }),
    ]);

    return { items, total, page, limit };
  }

  // CONTENT SEARCH CONFIGURATION
  const searchConfig = {
    posts: {
      table: 'posts',
      alias: 'p',
      statusCondition: "p.status = 'published'",
      searchCondition: `(
        ${containsTerm('p.title')}
        OR ${containsTerm('p.body')}
        OR ${containsTerm("array_to_string(p.tags, ' ')")}
      )`,
      orderBy: 'p.created_at DESC, p.id DESC',

      select: `
        SELECT p.id::text AS "id",
               p.author_id::text AS "authorId",
               u.display_name AS "authorName",
               u.initials AS "authorInitials",
               u.avatar_color AS "authorColor",
               p.circle_id::text AS "circleId",
               c.name AS "circleName",
               p.title, p.body,
               p.image_url AS "imageUrl",
               p.tags, p.visibility, p.status,
               p.like_count AS "likeCount",
               p.created_at AS "createdAt",
               p.updated_at AS "updatedAt"
        FROM posts p
        JOIN users u ON u.id = p.author_id
        LEFT JOIN circles c ON c.id = p.circle_id
      `,
    },

    discussions: {
      table: 'discussions',
      alias: 'd',
      statusCondition: "d.status NOT IN ('removed', 'closed')",
      searchCondition: `(
        ${containsTerm('d.title')}
        OR ${containsTerm('d.body')}
        OR ${containsTerm("array_to_string(d.tags, ' ')")}
      )`,
      orderBy: 'd.created_at DESC, d.id DESC',

      select: `
        SELECT d.id::text AS "id",
               d.author_id::text AS "authorId",
               u.display_name AS "authorName",
               u.initials AS "authorInitials",
               u.avatar_color AS "authorColor",
               d.circle_id::text AS "circleId",
               c.name AS "circleName",
               d.title, d.body,
               d.image_url AS "imageUrl",
               d.category, d.tags,
               d.visibility, d.status,
               d.votes,
               d.comments_count AS "commentsCount",
               d.created_at AS "createdAt",
               d.updated_at AS "updatedAt"
        FROM discussions d
        JOIN users u ON u.id = d.author_id
        LEFT JOIN circles c ON c.id = d.circle_id
      `,
    },

    knowledge: {
      table: 'knowledge_articles',
      alias: 'k',
      statusCondition: "k.status = 'published'",
      searchCondition: `(
        ${containsTerm('k.title')}
        OR ${containsTerm('k.summary')}
        OR ${containsTerm('k.category')}
      )`,
      orderBy: 'k.published_at DESC, k.created_at DESC, k.id DESC',

      select: `
        SELECT k.id::text AS "id",
               k.author_id::text AS "authorId",
               u.display_name AS "authorName",
               u.initials AS "authorInitials",
               u.avatar_color AS "authorColor",
               k.circle_id::text AS "circleId",
               c.name AS "circleName",
               k.title, k.subtitle, k.summary, k.body,
               k.cover_image AS "coverImage",
               k.category, k.tags,
               k.visibility, k.status, k.format,
               k.published_at AS "publishedAt",
               k.created_at AS "createdAt",
               k.updated_at AS "updatedAt"
        FROM knowledge_articles k
        JOIN users u ON u.id = k.author_id
        LEFT JOIN circles c ON c.id = k.circle_id
      `,
    },
  };

  const config = searchConfig[type];

  if (!config) {
    throw new Error('Unsupported search type');
  }

  const whereCondition = `
    ${config.statusCondition}
    AND ${config.searchCondition}
    AND ${accessibleContentSql(config.alias, 2)}
  `;

  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM ${config.table} ${config.alias}
    WHERE ${whereCondition}
  `;

  const itemsSql = `
    ${config.select}
    WHERE ${whereCondition}
    ORDER BY ${config.orderBy}
    LIMIT $3 OFFSET $4
  `;

  const [itemsResult, countResult] = await Promise.all([
    query(itemsSql, [term, viewerId, limit, offset]),
    query(countSql, [term, viewerId]),
  ]);

  return {
    items: itemsResult.rows,
    total: countResult.rows[0].total,
    page,
    limit,
  };
};
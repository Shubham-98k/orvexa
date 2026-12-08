import { query } from '../db/client.js';
import { accessibleContentSql } from './contentAccess.js';

export const getSavedItems = async (userId, itemType = null) => {
  const result = await query(
    `SELECT id::text AS "id",
            user_id::text AS "userId", item_type AS "itemType",
            item_id::text AS "itemId", title, description, author, category,
            metadata, created_at AS "createdAt"
     FROM saves
     WHERE user_id = $1 AND ($2::text IS NULL OR item_type = $2)
     ORDER BY created_at DESC`,
    [userId, itemType]
  );
  return result.rows;
};

export const getSavedContent = async (itemType, ids, viewerId) => {
  if (!ids.length) return [];

  const statements = {
    post: `
      SELECT p.id::text AS "id",
             p.author_id::text AS "authorId", u.display_name AS "authorName",
             u.username AS "authorUsername", u.avatar AS "authorAvatar",
             p.circle_id::text AS "circleId", c.name AS "circleName",
             p.title, p.body, p.image_url AS "imageUrl", p.tags, p.visibility,
             p.status, p.like_count AS "likeCount", p.save_count AS "saveCount",
             p.created_at AS "createdAt", p.updated_at AS "updatedAt"
      FROM posts p
      JOIN users u ON u.id = p.author_id
      LEFT JOIN circles c ON c.id = p.circle_id
      WHERE p.id = ANY($1::uuid[]) AND p.status = 'published'
        AND ${accessibleContentSql('p', 2)}
    `,
    discussion: `
      SELECT d.id::text AS "id",
             d.author_id::text AS "authorId", u.display_name AS "authorName",
             u.username AS "authorUsername", u.avatar AS "authorAvatar",
             d.circle_id::text AS "circleId", c.name AS "circleName",
             d.title, d.body, d.image_url AS "imageUrl", d.category, d.tags,
             d.visibility, d.status, d.votes, d.comments_count AS "commentsCount",
             d.created_at AS "createdAt", d.updated_at AS "updatedAt"
      FROM discussions d
      JOIN users u ON u.id = d.author_id
      LEFT JOIN circles c ON c.id = d.circle_id
      WHERE d.id = ANY($1::uuid[]) AND d.status NOT IN ('removed', 'closed')
        AND ${accessibleContentSql('d', 2)}
    `,
    knowledge: `
      SELECT k.id::text AS "id",
             k.author_id::text AS "authorId", u.display_name AS "authorName",
             u.username AS "authorUsername", u.avatar AS "authorAvatar",
             k.circle_id::text AS "circleId", c.name AS "circleName",
             k.title, k.subtitle, k.summary, k.content, k.body,
             k.cover_image AS "coverImage", k.format, k.category,
             k.topics, k.tags, k.visibility, k.status, k.read_time AS "readTime",
             k.published_at AS "publishedAt", k.created_at AS "createdAt",
             k.updated_at AS "updatedAt"
      FROM knowledge_articles k
      JOIN users u ON u.id = k.author_id
      LEFT JOIN circles c ON c.id = k.circle_id
      WHERE k.id = ANY($1::uuid[]) AND k.status = 'published'
        AND ${accessibleContentSql('k', 2)}
    `,
  };

  if (!Object.hasOwn(statements, itemType)) return [];
  const statement = statements[itemType];
  const result = await query(statement, [ids, viewerId]);
  return result.rows;
};

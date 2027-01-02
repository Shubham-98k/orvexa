import { notifyComment, notifyReaction } from './notificationRepo.js';
import { query, withTransaction } from '../db/client.js';
import { accessibleContentSql, canViewProfileDetailsSql } from './contentAccess.js';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Identifiers are selected by the route, never supplied by the request body.
const targets = {
  post: {
    table: 'posts', comments: 'visible_post_replies', key: 'post_id', parent: 'parent_reply_id', likes: 'post_reply_likes',
    available: "root.status = 'published' AND root.converted_to_discussion_id IS NULL",
  },
  knowledge: {
    table: 'knowledge_articles', comments: 'visible_knowledge_comments', key: 'article_id', parent: 'parent_comment_id', likes: 'knowledge_comment_likes',
    available: "root.status = 'published'",
  },
};

export function commentLikesSql(type, alias, viewerParam) {
  const { likes } = targets[type];
  return `(SELECT COUNT(*)::int FROM ${likes} l WHERE l.comment_id = ${alias}.id) AS "likeCount",
    EXISTS (SELECT 1 FROM ${likes} l WHERE l.comment_id = ${alias}.id AND l.user_id = $${viewerParam}) AS "hasLiked"`;
}

export async function toggleCommentLike(type, rootId, commentId, userId) {
  if (!uuid.test(rootId) || !uuid.test(commentId)) return null;
  const { table, comments, key, parent, likes, available } = targets[type];
  return withTransaction(async client => {
    const target = await client.query(
      `SELECT c.id, c.author_id, c.${parent} AS parent_id FROM ${comments} c JOIN ${table} root ON root.id = c.${key}
       WHERE root.id = $1 AND c.id = $2 AND ${available}
         AND ${accessibleContentSql('root', 3)} FOR UPDATE OF c`,
      [rootId, commentId, userId]
    );
    if (!target.rowCount) return null;
    const params = [commentId, userId];
    const removed = await client.query(`DELETE FROM ${likes} WHERE comment_id = $1 AND user_id = $2`, params);
    let notifiedUsers = [];
    if (!removed.rowCount) {
      await client.query(`INSERT INTO ${likes} (comment_id, user_id) VALUES ($1, $2)`, params);
      notifiedUsers = await notifyReaction(client, {
        actorId: userId, targetType: type, targetId: rootId, commentId,
        recipientId: target.rows[0].author_id, type: 'like',
        action: target.rows[0].parent_id ? 'liked your reply' : 'liked your comment',
      });
    }
    const count = await client.query(`SELECT COUNT(*)::int AS total FROM ${likes} WHERE comment_id = $1`, [commentId]);
    return { notifiedUsers, hasLiked: !removed.rowCount, likeCount: count.rows[0].total };
  });
}

const knowledgeRows = `SELECT c.id, c.article_id AS "articleId", c.parent_comment_id AS "parentReplyId",
  c.body, c.created_at AS "createdAt", u.id AS "authorId", u.display_name AS "authorName",
  u.initials AS "authorInitials", u.avatar AS "authorAvatar", u.avatar_color AS "authorColor",
  CASE WHEN ${canViewProfileDetailsSql('u', 2)} THEN u.headline END AS "authorHeadline",
  ${commentLikesSql('knowledge', 'c', 2)}
  FROM visible_knowledge_comments c JOIN users u ON u.id = c.author_id
  JOIN knowledge_articles k ON k.id = c.article_id
  WHERE k.id = $1 AND k.status = 'published' AND ${accessibleContentSql('k', 2)}`;

export async function getKnowledgeComments(articleId, viewerId) {
  const result = await query(`${knowledgeRows} ORDER BY c.created_at, c.id`, [articleId, viewerId]);
  return result.rows;
}

export async function addKnowledgeComment(articleId, userId, body, parentId = null) {
  if (!uuid.test(articleId) || (parentId !== null && (typeof parentId !== 'string' || !uuid.test(parentId)))) return null;
  return withTransaction(async client => {
    const result = await client.query(
      `INSERT INTO knowledge_comments (article_id, author_id, body, parent_comment_id)
       SELECT k.id, $2, $3, $4 FROM knowledge_articles k
       WHERE k.id = $1 AND k.status = 'published' AND ${accessibleContentSql('k', 2)}
         AND ($4::uuid IS NULL OR EXISTS (
           SELECT 1 FROM visible_knowledge_comments WHERE article_id = k.id AND id = $4
         )) RETURNING id`,
      [articleId, userId, body, parentId]
    );
    if (!result.rowCount) return null;
    const reply = await client.query(`${knowledgeRows} AND c.id = $3`, [articleId, userId, result.rows[0].id]);
    const authors = await client.query(
      `SELECT k.author_id, parent.author_id AS parent_author_id
       FROM knowledge_articles k LEFT JOIN visible_knowledge_comments parent
         ON parent.article_id = k.id AND parent.id = $2
       WHERE k.id = $1`, [articleId, parentId]
    );
    const notifiedUsers = await notifyComment(client, {
      actorId: userId, targetType: 'knowledge', targetId: articleId, commentId: result.rows[0].id,
      rootAuthorId: authors.rows[0].author_id, parentAuthorId: authors.rows[0].parent_author_id,
    });
    return { reply: reply.rows[0], notifiedUsers };
  });
}

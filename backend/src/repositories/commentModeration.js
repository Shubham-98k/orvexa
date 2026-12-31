import { reconcileDiscussionCountsWithClient } from './discussionRepo.js';

const targets = {
  post_reply: { table: 'post_replies', parent: 'posts', key: 'post_id', label: 'Post comment' },
  knowledge_comment: { table: 'knowledge_comments', parent: 'knowledge_articles', key: 'article_id', label: 'Knowledge comment' },
  contribution: { table: 'discussion_contributions', parent: 'discussions', key: 'discussion_id', label: 'Discussion contribution' },
};

// Called inside the same transaction as the report decision and moderation log.
export async function removeReportedComment(client, report, actor, reason, circleId) {
  const { table, parent, key, label } = targets[report.targetType];
  const discussion = report.targetType === 'contribution';
  const scope = report.targetType === 'knowledge_comment' ? 'COALESCE(p.circle_id, p.origin_circle_id)' : 'p.circle_id';
  const { rows: [item] } = await client.query(
    `SELECT c.author_id, p.id AS parent_id, ${scope} AS circle_id,
            ${discussion ? 'c.status' : "CASE WHEN c.removed_at IS NULL THEN 'active' ELSE 'removed' END"} AS status
     FROM ${table} c JOIN ${parent} p ON p.id = c.${key}
     WHERE c.id = $1 FOR UPDATE OF p, c`, [report.targetId]
  );
  if (!item) return { error: 'Reported comment no longer exists.', status: 404 };
  if (item.circle_id !== circleId) return { error: 'Comment belongs to another moderation queue.', status: 403 };
  if (item.status !== 'active') return { error: 'This comment is already hidden.', status: 409 };

  // Preserve descendants and their likes even when their parent is hidden.
  await client.query(
    `UPDATE ${table} SET ${discussion ? "status = 'removed', updated_at = NOW()" : 'removed_at = NOW()'} WHERE id = $1`,
    [report.targetId]
  );
  if (discussion) await reconcileDiscussionCountsWithClient(client, item.parent_id);
  if (report.targetType === 'post_reply') {
    await client.query(
      'UPDATE posts SET comment_count = (SELECT COUNT(*) FROM visible_post_replies WHERE post_id = $1) WHERE id = $1',
      [item.parent_id]
    );
  }
  if (actor.id !== item.author_id) {
    await client.query(
      `INSERT INTO notifications (recipient_id, actor_id, actor_name, actor_initials, actor_color,
        type, title, message, reason, target_type, target_id, circle_id)
       VALUES ($1,$2,$3,$4,$5,'content_deleted',$6,$7,$7,$8,$9,$10)`,
      [item.author_id, actor.id, actor.displayName || actor.username || 'Moderation team',
        actor.initials || 'MOD', actor.avatarColor || 'purple', label + ' removed by moderation',
        reason, report.targetType, report.targetId, circleId]
    );
  }
  return { previousStatus: item.status, newStatus: 'removed', content: { authorId: item.author_id } };
}

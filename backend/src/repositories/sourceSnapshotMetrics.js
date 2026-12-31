import { query } from '../db/client.js';
import { accessibleContentSql } from './contentAccess.js';
import {
  migratedReplyContributionJoinSql,
  migratedReplyIsAvailableSql,
} from './migratedReplyPrivacy.js';

export const getAvailableSourceSnapshotMetrics = async ({
  sourceType,
  sourceId,
  snapshotBoundaryTime,
  createdAt,
  viewerId,
  includeReplies = true,
  executeQuery = query,
}) => {
  const boundary = snapshotBoundaryTime || createdAt || new Date();

  if (sourceType === 'discussion') {
    if (!includeReplies) {
      return { totalEligibleSources: 0, uniqueContributors: 0 };
    }
    const result = await executeQuery(
      `SELECT COUNT(*)::int AS "totalEligibleSources",
              COUNT(DISTINCT dc.author_id)::int AS "uniqueContributors"
       FROM discussion_contributions dc
       JOIN discussions d ON d.id = dc.discussion_id
       WHERE dc.discussion_id = $1 AND dc.status = 'active'
         AND dc.created_at <= $2
         AND ${accessibleContentSql('d', 3)}`,
      [sourceId, boundary, viewerId || null]
    );
    return result.rows[0] || { totalEligibleSources: 0, uniqueContributors: 0 };
  }

  if (sourceType === 'post') {
    if (!includeReplies) {
      const result = await executeQuery(
        `SELECT 1 AS "totalEligibleSources", 1 AS "uniqueContributors"
         FROM posts p
         WHERE p.id = $1 AND p.status = 'published'
           AND ${accessibleContentSql('p', 2)}`,
        [sourceId, viewerId || null]
      );
      return result.rows[0] || { totalEligibleSources: 0, uniqueContributors: 0 };
    }

    const result = await executeQuery(
      `SELECT 1 + COUNT(pr.id)::int AS "totalEligibleSources",
              COUNT(DISTINCT pr.author_id)::int
                + CASE WHEN BOOL_OR(pr.author_id = p.author_id) THEN 0 ELSE 1 END
                AS "uniqueContributors"
       FROM posts p
       LEFT JOIN post_replies pr
         ON pr.post_id = p.id AND pr.created_at <= $2
       ${migratedReplyContributionJoinSql('pr', 'linked_dc')}
       WHERE p.id = $1 AND p.status = 'published'
         AND ${accessibleContentSql('p', 3)}
         AND (pr.id IS NULL OR ${migratedReplyIsAvailableSql('pr', 'linked_dc')})
       GROUP BY p.author_id`,
      [sourceId, boundary, viewerId || null]
    );
    return result.rows[0] || { totalEligibleSources: 0, uniqueContributors: 0 };
  }

  throw new Error(`Unsupported sourceType: ${sourceType}`);
};

import { query } from '../db/client.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isStaff = (user) =>
  ['admin', 'moderator'].includes(user?.platformRole) ||
  ['admin', 'moderator'].includes(user?.role);

export const getAccountModerationHistory = async (req, res, next) => {
  try {
    if (!isStaff(req.user)) {
      return res.status(403).json({ error: 'Staff access required' });
    }

    const { userId } = req.params;

    if (!UUID.test(userId)) {
      return res.status(404).json({ error: 'User not found' });
    }

    const userResult = await query(
      'SELECT id FROM users WHERE id = $1',
      [userId]
    );

    if (!userResult.rows.length) {
      return res.status(404).json({ error: 'User not found' });
    }

    const [reports, auditLogs] = await Promise.all([
      query(
        `SELECT
           r.id::text AS "recordId",
           r.target_type AS "targetType",
           r.target_id::text AS "targetId",
           r.reporter_id::text AS "reporterId",
           reporter.display_name AS "reporterName",
    
           r.reason,
           r.status AS outcome,
           r.created_at AS "timestamp",
           CASE
             WHEN r.target_type = 'user' THEN r.target_id
             WHEN r.target_type = 'post' THEN p.author_id
             WHEN r.target_type = 'discussion' THEN d.author_id
             WHEN r.target_type = 'contribution' THEN dc.author_id
             WHEN r.target_type = 'knowledge' THEN k.author_id
             WHEN r.target_type = 'message' THEN m.sender_id
             WHEN r.target_type = 'circle' THEN c.owner_id
           END::text AS "contentAuthorId"
         FROM reports r
         JOIN users reporter ON reporter.id = r.reporter_id
        
         LEFT JOIN posts p ON r.target_type = 'post' AND p.id = r.target_id
         LEFT JOIN discussions d ON r.target_type = 'discussion' AND d.id = r.target_id
         LEFT JOIN discussion_contributions dc
           ON r.target_type = 'contribution' AND dc.id = r.target_id
         LEFT JOIN knowledge_articles k
           ON r.target_type = 'knowledge' AND k.id = r.target_id
         LEFT JOIN messages m ON r.target_type = 'message' AND m.id = r.target_id
         LEFT JOIN circles c ON r.target_type = 'circle' AND c.id = r.target_id
         WHERE
           (r.target_type = 'user' AND r.target_id = $1)
           OR
           CASE
             WHEN r.target_type = 'post' THEN p.author_id
             WHEN r.target_type = 'discussion' THEN d.author_id
             WHEN r.target_type = 'contribution' THEN dc.author_id
             WHEN r.target_type = 'knowledge' THEN k.author_id
             WHEN r.target_type = 'message' THEN m.sender_id
             WHEN r.target_type = 'circle' THEN c.owner_id
           END = $1`,
        [userId]
      ),

      query(
        `SELECT
           a.id::text AS "recordId",
           a.action AS "eventType",
           a.target_type AS "targetType",
           a.target_id::text AS "targetId",
           a.actor_id::text AS "staffActorId",
           a.actor_name AS "staffActorName",
           a.actor_role AS "staffActorRole",
           a.reason,
           a.created_at AS "timestamp",
           CASE
             WHEN a.target_type = 'user' THEN a.target_id
             WHEN a.target_type = 'post' THEN p.author_id
             WHEN a.target_type = 'discussion' THEN d.author_id
             WHEN a.target_type = 'contribution' THEN dc.author_id
             WHEN a.target_type = 'knowledge' THEN k.author_id
             WHEN a.target_type = 'message' THEN m.sender_id
             WHEN a.target_type = 'circle' THEN c.owner_id
             WHEN a.target_type = 'content_appeal' THEN ca.user_id
           END::text AS "contentAuthorId",
           ca.status AS "appealOutcome"
         FROM audit_logs a
         LEFT JOIN posts p ON a.target_type = 'post' AND p.id = a.target_id
         LEFT JOIN discussions d ON a.target_type = 'discussion' AND d.id = a.target_id
         LEFT JOIN discussion_contributions dc
           ON a.target_type = 'contribution' AND dc.id = a.target_id
         LEFT JOIN knowledge_articles k
           ON a.target_type = 'knowledge' AND k.id = a.target_id
         LEFT JOIN messages m ON a.target_type = 'message' AND m.id = a.target_id
         LEFT JOIN circles c ON a.target_type = 'circle' AND c.id = a.target_id
         LEFT JOIN content_appeals ca
           ON a.target_type = 'content_appeal' AND ca.id = a.target_id
         WHERE
           (a.target_type = 'user' AND a.target_id = $1)
           OR
           CASE
             WHEN a.target_type = 'post' THEN p.author_id
             WHEN a.target_type = 'discussion' THEN d.author_id
             WHEN a.target_type = 'contribution' THEN dc.author_id
             WHEN a.target_type = 'knowledge' THEN k.author_id
             WHEN a.target_type = 'message' THEN m.sender_id
             WHEN a.target_type = 'circle' THEN c.owner_id
             WHEN a.target_type = 'content_appeal' THEN ca.user_id
           END = $1`,
        [userId]
      ),
    ]);

    const reportEvents = reports.rows.map((report) => ({
      ...report,
      eventType: 'report_submitted',
      reportedSubjectId:
        report.targetType === 'user' ? report.targetId : null,
      outcome: report.outcome,
      safeRecordReference: {
        type: 'report',
        id: report.recordId,
      },
    }));

    const auditEvents = auditLogs.rows.map((event) => ({
      ...event,
      outcome: event.appealOutcome || event.eventType,
      safeRecordReference: {
        type: 'audit_log',
        id: event.recordId,
      },
    }));

    const events = [...reportEvents, ...auditEvents].sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime() ||
        a.recordId.localeCompare(b.recordId)
    );

    return res.json({ userId, events });
  } catch (error) {
    next(error);
  }
};
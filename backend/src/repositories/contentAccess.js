import { query } from '../db/client.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const canViewProfileDetailsSql = (userAlias, viewerParam) => `
  (
    COALESCE(${userAlias}.privacy_profile_visibility, 'public') = 'public'
    OR ${userAlias}.id = $${viewerParam}
    OR (
      ${userAlias}.privacy_profile_visibility = 'followers'
      AND $${viewerParam}::uuid IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM user_followers visible_profile_follow
        WHERE visible_profile_follow.follower_id = $${viewerParam}
          AND visible_profile_follow.following_id = ${userAlias}.id
      )
    )
  )
`;

export const accessibleContentSql = (tableAlias, viewerParam) => `
  (
    ${tableAlias}.circle_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM circles visible_circle
      WHERE visible_circle.id = ${tableAlias}.circle_id
        AND visible_circle.status = 'active'
        AND (
          EXISTS (
            SELECT 1
            FROM circle_memberships visible_membership
            WHERE visible_membership.circle_id = visible_circle.id
              AND visible_membership.user_id = $${viewerParam}
              AND visible_membership.status = 'active'
          )
          OR visible_circle.owner_id = $${viewerParam}
          OR (visible_circle.visibility = 'public' AND ${tableAlias}.visibility = 'public')
        )
    )
  )
  AND (
    ${tableAlias}.visibility = 'public'
    OR (
      ${tableAlias}.visibility = 'followers'
      AND (
        ${tableAlias}.author_id = $${viewerParam}
        OR EXISTS (
          SELECT 1
          FROM user_followers visible_follow
          WHERE visible_follow.follower_id = $${viewerParam}
            AND visible_follow.following_id = ${tableAlias}.author_id
        )
      )
    )
    OR (
      ${tableAlias}.visibility = 'circle'
      AND ${tableAlias}.circle_id IS NOT NULL
      AND (
        EXISTS (
          SELECT 1
          FROM circle_memberships visible_membership
          WHERE visible_membership.circle_id = ${tableAlias}.circle_id
            AND visible_membership.user_id = $${viewerParam}
            AND visible_membership.status = 'active'
        )
        OR EXISTS (
          SELECT 1
          FROM circles visible_circle
          WHERE visible_circle.id = ${tableAlias}.circle_id
            AND visible_circle.owner_id = $${viewerParam}
        )
      )
    )
  )
`;

export const authorizeCircleContentSql = async (
  { circleId, userId, contentType, visibility },
  executeQuery = query
) => {
  const allowedWithoutCircle = ['post', 'knowledge'].includes(contentType)
    ? ['public', 'followers']
    : ['public'];
  if (!circleId) {
    if (visibility && !allowedWithoutCircle.includes(visibility)) {
      return { error: 'Invalid content visibility', status: 400 };
    }
    return { circle: null, visibility: visibility || 'public' };
  }
  if (!uuidPattern.test(String(circleId))) {
    return { error: 'A valid Circle is required', status: 400 };
  }

  const result = await executeQuery(
    `SELECT c.id::text AS "id", c.name, c.visibility AS "circleVisibility",
            c.settings, c.owner_id::text AS "ownerId",
            cm.role AS "membershipRole", cm.status AS "membershipStatus"
     FROM circles c
     LEFT JOIN circle_memberships cm
       ON cm.circle_id = c.id AND cm.user_id = $2
     WHERE c.id = $1 AND c.status = 'active'`,
    [circleId, userId]
  );
  const circle = result.rows[0];
  if (!circle) return { error: 'Circle not found or unavailable', status: 404 };

  const isOwner = circle.ownerId === userId;
  const isMember = isOwner || circle.membershipStatus === 'active';
  const role = isOwner ? 'owner' : isMember ? circle.membershipRole : null;
  const visitorSetting = contentType === 'post'
    ? 'allowVisitorPosts'
    : contentType === 'discussion'
      ? 'allowVisitorDiscussions'
      : null;
  if (
    !isMember &&
    (
      circle.circleVisibility !== 'public' ||
      !visitorSetting ||
      circle.settings?.[visitorSetting] !== true
    )
  ) {
    return { error: 'Join this Circle before publishing content', status: 403 };
  }

  const contentVisibility = visibility || 'circle';
  if (!['public', 'circle'].includes(contentVisibility)) {
    return { error: 'Invalid content visibility', status: 400 };
  }
  if (!isMember && contentVisibility === 'circle') {
    return { error: 'Join this Circle to publish Circle-only content', status: 403 };
  }
  if (contentVisibility === 'public' && circle.circleVisibility !== 'public') {
    return { error: 'Content in a private Circle must remain Circle-only', status: 400 };
  }

  return {
    circle: { id: circle.id, name: circle.name },
    role,
    visibility: contentVisibility,
  };
};

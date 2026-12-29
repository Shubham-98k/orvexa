import { isIP } from 'node:net';
import { getSavedContent } from '../repositories/libraryRepo.js';
import { query } from '../db/client.js';
import { getAuthorizedConversation } from '../repositories/messageRepo.js';
import { accessibleContentSql, canViewProfileDetailsSql } from '../repositories/contentAccess.js';
import { enabled, readable, readImage, saveImage } from '../services/mediaStorage.js';
import { replaceInlineImages } from '../services/mediaReferences.js';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const circleAccess = `c.status = 'active' AND (c.visibility = 'public' OR c.owner_id = $2 OR EXISTS (
  SELECT 1 FROM circle_memberships m WHERE m.circle_id = c.id AND m.user_id = $2 AND m.status = 'active'
))`;

// Only the uploader's own publications can grant access. Pasting a private
// reference into another user's public post cannot make that image public.
const reads = {
  content: `SELECT 1 FROM posts p WHERE p.author_id = $1 AND p.status = 'published'
    AND (p.image_url = $3 OR strpos(p.body, $3) > 0) AND ${accessibleContentSql('p', 2)}
    UNION ALL SELECT 1 FROM discussions d WHERE d.author_id = $1 AND d.status NOT IN ('removed','closed')
    AND (d.image_url = $3 OR strpos(d.body, $3) > 0) AND ${accessibleContentSql('d', 2)}
    UNION ALL SELECT 1 FROM knowledge_articles k WHERE k.author_id = $1 AND k.status = 'published'
    AND (k.cover_image = $3 OR strpos(k.body::text, $3) > 0 OR strpos(k.content, $3) > 0)
    AND ${accessibleContentSql('k', 2)} LIMIT 1`,
  avatar: `SELECT 1 FROM users u WHERE u.id = $1 AND u.avatar = $3 AND ${canViewProfileDetailsSql('u', 2)}`,
  circle: `SELECT 1 FROM circles c WHERE c.owner_id = $1 AND $3 IN (c.avatar,c.cover_image) AND ${circleAccess}`,
  branding: `SELECT 1 FROM circles c WHERE c.id = $1 AND $3 IN (c.avatar,c.cover_image) AND ${circleAccess}`,
  chat: `SELECT 1 FROM messages WHERE conversation_id = $1 AND $2::uuid IS NOT NULL
    AND moderation_status = 'active' AND deleted_at IS NULL AND strpos(attachments::text, $3) > 0 LIMIT 1`,
};

async function canManage(circle, viewer) {
  if (!uuid.test(circle) || !viewer) return false;
  const result = await query(`SELECT 1 FROM circles c WHERE c.id = $1 AND c.status = 'active'
    AND (c.owner_id = $2 OR EXISTS (SELECT 1 FROM circle_memberships m WHERE m.circle_id = c.id
      AND m.user_id = $2 AND m.status = 'active' AND m.role IN ('admin','moderator','owner')))`, [circle, viewer]);
  return result.rows.length > 0;
}

export async function canRead(kind, scope, viewer, path) {
  if (!uuid.test(scope)) return false;
  if (kind === 'saved') {
    if (!viewer) return false;
    const { rows: [save] } = await query(
      `SELECT item_id, item_type FROM saves WHERE id = $1 AND user_id = $2
        AND (strpos(description, $3) > 0 OR strpos(metadata::text, $3) > 0)`, [scope, viewer, path]);
    return !!save && (await getSavedContent(save.item_type, [save.item_id], viewer)).length > 0;
  }
  if (!Object.hasOwn(reads, kind)) return false;
  if (kind === 'branding' && await canManage(scope, viewer)) return true;
  if (kind === 'chat') {
    if (!viewer || !(await getAuthorizedConversation(scope, viewer)).conversation) return false;
  } else if (viewer === scope && (kind === 'circle' || kind === 'avatar')) {
    return true;
  }
  if ((await query(reads[kind], [scope, viewer, path])).rows.length) return true;
  if (kind !== 'content' || viewer !== scope) return false;

  // Permit the author's drafts and unsaved previews, but never bypass
  // membership checks on media attached to a circle publication.
  const attached = await query(
    `SELECT 1 FROM posts WHERE author_id = $1 AND circle_id IS NOT NULL
       AND (image_url = $2 OR strpos(body, $2) > 0)
     UNION ALL SELECT 1 FROM discussions WHERE author_id = $1 AND circle_id IS NOT NULL
       AND (image_url = $2 OR strpos(body, $2) > 0)
     UNION ALL SELECT 1 FROM knowledge_articles WHERE author_id = $1 AND circle_id IS NOT NULL
       AND (cover_image = $2 OR strpos(body::text, $2) > 0 OR strpos(content, $2) > 0) LIMIT 1`,
    [scope, path]);
  return !attached.rows.length;
}

export async function serveMedia(req, res) {
  const { kind, scope, file } = req.params;
  const [id, format] = file.split('.');
  const path = `/media/${kind}/${scope}/${file}`;
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  if (!readable() || !uuid.test(id) || !['jpeg','png','webp'].includes(format) || file !== id + '.' + format ||
      !(await canRead(kind, scope, req.user?.id ?? null, path))) return res.sendStatus(404);
  // Only Render's edge is trusted to append the client address.
  const forwarded = process.env.RENDER === 'true' && req.get('x-forwarded-for')?.split(',').at(-1).trim();
  const ip = forwarded && isIP(forwarded) ? forwarded : req.ip;
  res.type('image/' + format).send(await readImage(path, { user: req.user?.id, ip }));
}

export async function uploadMedia(req, res) {
  const { kind } = req.params;
  if (!enabled() || !['content','circle','avatar'].includes(kind)) return res.sendStatus(404);
  const circleId = kind === 'circle' && req.query.circleId;
  if (circleId && !await canManage(circleId, req.user.id)) return res.sendStatus(403);
  const url = await saveImage(circleId ? 'branding' : kind, circleId || req.user.id, req.body, req.get('Content-Type'), { user: req.user.id });
  res.status(201).json({ url });
}

// Accept older clients and edits of rows still containing embedded images.
export const inlineMedia = (kind, ...keys) => async (req, res, next) => {
  if (enabled() && req.body) {
    const fields = Object.fromEntries(keys.filter(k => Object.hasOwn(req.body, k)).map(k => [k, req.body[k]]));
    const circleId = kind === 'circle' && req.params.circleId;
    if (circleId && !await canManage(circleId, req.user.id)) return res.sendStatus(403);
    Object.assign(req.body, await replaceInlineImages(fields, circleId ? 'branding' : kind, circleId || req.user.id,
      (type, scope, bytes, mime) => saveImage(type, scope, bytes, mime, { user: req.user.id })));
  }
  next();
};

import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { query, closePool } from '../src/db/client.js';
import { enabled, prepareImage, saveImage } from '../src/services/mediaStorage.js';
import { replaceInlineImages } from '../src/services/mediaReferences.js';

// Identifiers are fixed here. The last column lists JSONB fields.
const sources = [
  ['users', 'avatar', 'id', ['avatar']],
  ['circles', 'branding', 'id', ['avatar', 'cover_image']],
  ['posts', 'content', 'author_id', ['image_url', 'body']],
  ['discussions', 'content', 'author_id', ['image_url', 'body']],
  ['user_content_drafts', 'content', 'author_id', ['image_url', 'body']],
  ['knowledge_articles', 'content', 'author_id', ['cover_image', 'content', 'body'], ['body']],
  ['knowledge_drafts', 'content', 'author_id', ['cover_image', 'body'], ['body']],
  ['knowledge_versions', 'content', 'author_id', ['body'], ['body']],
  ['messages', 'chat', 'conversation_id', ['attachments'], ['attachments']],
  ['saves', 'saved', 'id', ['description', 'metadata'], ['metadata']],
];

export async function migrateMedia({ apply = false, run = query, store = saveImage } = {}) {
  if (apply && (!enabled() || process.env.RENDER_SERVICE_NAME !== 'orvexa-staging' ||
      process.env.R2_BUCKET !== 'orvexa-media-staging')) {
    throw new Error('Apply requires the configured orvexa-staging Render service.');
  }
  let failures = 0;
  let total = 0;
  for (const [table, kind, scope, fields, json = []] of sources) {
    let cursor = null;
    let count = 0;
    const filter = fields.map(field => field + "::text ILIKE '%data:image/%'").join(' OR ');
    for (;;) {
      const { rows } = await run(
        `SELECT id, xmin::text AS revision, ${scope} AS scope, ${fields.join(', ')}
         FROM ${table} WHERE ($1::uuid IS NULL OR id > $1) AND (${filter})
         ORDER BY id LIMIT 4`, [cursor]);
      if (!rows.length) break;
      for (const row of rows) {
        cursor = row.id;
        try {
          const values = Object.fromEntries(fields.map(field => [field, row[field]]));
          const updated = await replaceInlineImages(values, kind, row.scope, async (type, owner, bytes, mime) => {
            if (apply) return store(type, owner, bytes, mime, true);
            await prepareImage(bytes, mime);
            return '[dry run]';
          });
          if (apply) {
            const assignments = fields.map((field, i) => field + ' = $' + (i + 3));
            const result = await run(
              `UPDATE ${table} SET ${assignments.join(', ')} WHERE id = $1 AND xmin::text = $2`,
              [row.id, row.revision, ...fields.map(field => json.includes(field)
                ? JSON.stringify(updated[field]) : updated[field])]);
            if (!result.rowCount) throw new Error('Changed concurrently');
          }
          count++;
        } catch (err) {
          failures++;
          console.error('Skipped', table, row.id, err.status || err.code || 'check row or retry');
        }
      }
    }
    total += count;
    console.log(table, apply ? 'updated' : 'eligible', count);
  }
  return { total, failures };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await migrateMedia({ apply: process.argv.includes('--apply') });
    if (result.failures) process.exitCode = 1;
  } finally {
    await closePool();
  }
}

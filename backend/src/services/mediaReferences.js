import { mediaError, saveImage } from './mediaStorage.js';

// Supports image fields, Markdown, and nested editor blocks. Reuse primary
// images that also appear inline, without sharing keys across separate rows.
export async function replaceInlineImages(fields, kind, scope, upload = saveImage) {
  const replacements = new Map();
  async function visit(value) {
    if (Array.isArray(value)) {
      const result = [];
      for (const item of value) result.push(await visit(item));
      return result;
    }
    if (value && typeof value === 'object') {
      const result = [];
      for (const [key, item] of Object.entries(value)) result.push([key, await visit(item)]);
      return Object.fromEntries(result);
    }
    if (typeof value !== 'string' || !/data:image\//i.test(value)) return value;
    const pattern = /data:(image\/(?:jpeg|png|webp));base64,([a-z0-9+/]+=*)/gi;
    let result = '';
    let offset = 0;
    for (const entry of value.matchAll(pattern)) {
      const [match, mime, encoded] = entry;
      const start = entry.index;
      if (!replacements.has(match)) {
        const bytes = Buffer.from(encoded, 'base64');
        if (bytes.toString('base64') !== encoded || replacements.size >= 12) {
          throw mediaError(400, 'Invalid or excessive inline images.');
        }
        replacements.set(match, await upload(kind, scope, bytes, mime.toLowerCase()));
      }
      result += value.slice(offset, start) + replacements.get(match);
      offset = start + match.length;
    }
    result += value.slice(offset);
    if (/data:image\//i.test(result)) throw mediaError(400, 'Unsupported inline image.');
    return result;
  }
  return visit(fields);
}

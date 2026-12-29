import { randomUUID } from 'node:crypto';
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { inventory, mediaError, reserve, stored, usage } from './mediaQuota.js';
export { mediaError };

// Local development uses only the loopback MinIO service from docker-compose.yml.
export const usingMinio = () => process.env.NODE_ENV === 'development' &&
  (process.env.APP_ENV ?? 'development') === 'development' &&
  (process.env.MEDIA_STORAGE ?? 'minio') === 'minio' && !process.env.RENDER;
export const enabled = () => usingMinio() ||
  (process.env.MEDIA_STORAGE === 'r2' && process.env.APP_ENV === 'staging');
export const readable = () => enabled() ||
  (process.env.MEDIA_STORAGE === 'r2-readonly' && process.env.APP_ENV === 'staging');

export const maxInput = 8 * 1024 * 1024;
const invalid = () => mediaError(400, 'Choose a valid static JPEG, PNG or WebP up to 25 megapixels.');

export async function prepareImage(bytes, mime) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw invalid();
  if (bytes.length > maxInput) throw mediaError(413, 'Choose an image under 8 MiB.');
  const image = sharp(bytes, { limitInputPixels: 25_000_000, failOn: 'warning' });
  const info = await image.metadata().catch(() => { throw invalid(); });
  if (!['jpeg', 'png', 'webp'].includes(info.format) || mime !== 'image/' + info.format ||
      info.pages > 1 || (info.format === 'png' && bytes.includes(Buffer.from('acTL')))) throw invalid();

  // Validate pixels even when preserving the original encoded bytes.
  if (Math.max(info.width, info.height) <= 1600 && bytes.length <= 1_500_000 &&
      !info.exif && !info.xmp && !info.iptc && !info.comments?.length) {
    await image.stats().catch(() => { throw invalid(); });
    return { bytes, mime };
  }
  const output = await image.rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 84 }).toBuffer().catch(() => { throw invalid(); });
  if (output.length > 1_500_000) throw mediaError(413, 'Choose a smaller or less detailed image.');
  return { bytes: output, mime: 'image/webp' };
}

let minio;
let r2;
function storage() {
  if (usingMinio()) {
    minio ??= new S3Client({
      maxAttempts: 1,
      region: 'us-east-1', endpoint: 'http://127.0.0.1:9000', forcePathStyle: true,
      credentials: { accessKeyId: 'orvexa-dev', secretAccessKey: 'orvexa-local-only' },
    });
    return { client: minio, bucket: 'orvexa-media-local' };
  }
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  if (!readable() || !/^[a-f0-9]{32}$/.test(R2_ACCOUNT_ID) || !R2_ACCESS_KEY_ID ||
      !R2_SECRET_ACCESS_KEY || R2_BUCKET !== 'orvexa-media-staging') {
    throw mediaError(503, 'Staging media storage is unavailable.');
  }
  r2 ??= new S3Client({
    maxAttempts: 1,
    region: 'auto', endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  return { client: r2, bucket: R2_BUCKET };
}

export function mediaUsage(mode) {
  if (!readable()) return { disabled: true };
  return usage(usingMinio() ? 'orvexa-media-local' : 'orvexa-media-staging', mode);
}

export async function reconcileMedia(force = false) {
  if (!readable()) return false;
  const { client, bucket } = storage();
  return inventory(bucket, token => client.send(new ListObjectsV2Command({
    Bucket: bucket, ContinuationToken: token, MaxKeys: 1000,
  }), { abortSignal: AbortSignal.timeout(30000) }), force);
}

export async function readImage(path, actor) {
  try {
    const { client, bucket } = storage();
    await reserve(bucket, 'get', { actor });
    const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: path.slice(1) }));
    return Buffer.from(await result.Body.transformToByteArray());
  } catch (err) {
    if (err.media) throw err;
    if (err.name === 'NoSuchKey') throw mediaError(404, 'Image unavailable.');
    throw mediaError(503, 'Cannot read media.');
  }
}

export async function saveImage(kind, scope, bytes, mime, { verify = false, user } = {}) {
  if (!enabled()) throw mediaError(503, 'Media uploads disabled.');
  const prepared = await prepareImage(bytes, mime);
  const path = `/media/${kind}/${scope}/${randomUUID()}.${prepared.mime.split('/')[1]}`;
  try {
    const { client, bucket } = storage();
    const key = path.slice(1);
    const size = prepared.bytes.length;
    await reserve(bucket, 'put', { key, bytes: size, verify, actor: user ? { user } : null });
    await client.send(new PutObjectCommand({
      Bucket: bucket, Key: key, ContentLength: size, Body: prepared.bytes, ContentType: prepared.mime,
    }), { abortSignal: AbortSignal.timeout(60000) });
    await stored(bucket, key);
    if (verify && !(await readImage(path)).equals(prepared.bytes)) throw new Error('Verification failed');
  } catch (err) {
    if (err.media) throw err;
    throw mediaError(503, usingMinio() ? 'Local upload failed. Check docker compose ps -a and minio-init logs.' : 'Staging media upload failed.');
  }
  return path;
}

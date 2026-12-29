import { randomUUID } from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';

export const readable = () => process.env.APP_ENV === 'staging' && ['r2', 'r2-readonly'].includes(process.env.MEDIA_STORAGE);
export const enabled = () => process.env.MEDIA_STORAGE === 'r2' && process.env.APP_ENV === 'staging';
export const mediaError = (status, message) => Object.assign(new Error(message), { status });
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

let client;
function storage() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  if (!readable() || !/^[a-f0-9]{32}$/.test(R2_ACCOUNT_ID) || !R2_ACCESS_KEY_ID ||
      !R2_SECRET_ACCESS_KEY || R2_BUCKET !== 'orvexa-media-staging') {
    throw mediaError(503, 'Staging media storage is unavailable.');
  }
  client ??= new S3Client({
    region: 'auto', endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  return client;
}

export async function readImage(path) {
  try {
    const result = await storage().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: path.slice(1) }));
    return Buffer.from(await result.Body.transformToByteArray());
  } catch (err) {
    if (err.name === 'NoSuchKey') throw mediaError(404, 'Image unavailable.');
    throw mediaError(503, 'Cannot read staging media.');
  }
}

export async function saveImage(kind, scope, bytes, mime, verify = false) {
  if (!enabled()) throw mediaError(503, 'Staging uploads disabled.');
  const prepared = await prepareImage(bytes, mime);
  const path = `/media/${kind}/${scope}/${randomUUID()}.${prepared.mime.split('/')[1]}`;
  try {
    await storage().send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET, Key: path.slice(1), Body: prepared.bytes, ContentType: prepared.mime,
    }));
    if (verify && !(await readImage(path)).equals(prepared.bytes)) throw new Error('Verification failed');
  } catch {
    throw mediaError(503, 'Staging media upload failed.');
  }
  return path;
}

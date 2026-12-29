import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { prepareImage, maxInput } from '../src/services/mediaStorage.js';
import { replaceInlineImages } from '../src/services/mediaReferences.js';

const photo = (width = 64) => sharp({ create: { width, height: 50, channels: 3, background: 'pink' } });

test('compliant images remain byte-identical, including an already optimized WebP', async () => {
  for (const format of ['jpeg', 'png', 'webp']) {
    const bytes = await photo()[format]().toBuffer();
    const out = await prepareImage(bytes, 'image/' + format);
    assert.equal(out.bytes, bytes);
    assert.equal(out.mime, 'image/' + format);
  }
});

test('large originals resize once and metadata is stripped', async () => {
  const original = await photo(2304).withMetadata().jpeg().toBuffer();
  const out = await prepareImage(original, 'image/jpeg');
  const info = await sharp(out.bytes).metadata();
  assert.equal(info.width, 1600);
  assert.equal(info.format, 'webp');
  assert.equal(info.exif, undefined);
  assert.equal((await prepareImage(out.bytes, out.mime)).bytes, out.bytes);
});

test('rejects spoofed, corrupt and over-limit inputs', async () => {
  const jpeg = await photo().jpeg().toBuffer();
  for (const bad of [Buffer.from('<svg/>'), jpeg.subarray(0, -15), Buffer.alloc(maxInput + 1)]) {
    await assert.rejects(prepareImage(bad, 'image/jpeg'));
  }
  await assert.rejects(prepareImage(jpeg, 'image/png'));
});

test('legacy editor blocks, captions, markdown, and external URLs survive conversion', async () => {
  const data = 'data:image/jpeg;base64,' + (await photo().jpeg().toBuffer()).toString('base64');
  const fields = { image: data, body: 'text ![caption](' + data + ')', blocks: [{ content: data }, 'https://example.org/file'] };
  let calls = 0;
  const convert = input => replaceInlineImages(input, 'content', 'owner', async () => {
    calls++;
    return '/media/key';
  });
  const out = await convert(fields);
  assert.deepEqual(out, { image: '/media/key', body: 'text ![caption](/media/key)', blocks: [{content:'/media/key'}, 'https://example.org/file'] });
  assert.deepEqual(await convert(out), out);
  assert.equal(calls, 1);
  await assert.rejects(convert('data:image/svg+xml;base64,AAAA'));
});

test('MinIO is isolated from Render and shared database migrations', async () => {
  const { migrateMedia } = await import('../scripts/migrateMedia.js');
  const { usingMinio, enabled, readable } = await import('../src/services/mediaStorage.js');
  const previous = process.env;
  try {
    process.env = { NODE_ENV: 'development', DATABASE_URL: 'postgres://dev@localhost:5432/orvexa_dev' };
    assert.ok(usingMinio() && enabled() && readable());
    for (const url of ['postgres://dev@remote.invalid/orvexa_dev', 'postgres://dev@localhost/other',
      'postgres://dev@localhost/orvexa_dev?host=remote.invalid']) {
      process.env.DATABASE_URL = url;
      await assert.rejects(migrateMedia({ apply: true, run: assert.fail }), /local Docker/);
    }
    process.env.RENDER = 'true';
    assert.ok(!usingMinio() && !enabled());
    process.env.NODE_ENV = 'production';
    process.env.APP_ENV = 'staging';
    process.env.MEDIA_STORAGE = 'r2-readonly';
    assert.ok(readable() && !enabled() && !usingMinio());
    process.env.APP_ENV = 'production';
    assert.ok(!readable() && !enabled());
  } finally {
    process.env = previous;
  }
});

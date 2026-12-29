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

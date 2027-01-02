import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mock, test } from 'node:test';
import sharp from 'sharp';
import app from '../src/app.js';
import { sessionHeaders } from './sessionHeaders.js';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { migrateMedia } from '../scripts/migrateMedia.js';
import { getPool, closePool } from '../src/db/client.js';
import { canRead } from '../src/controllers/mediaController.js';
import { readImage, usingMinio, mediaUsage, reconcileMedia, saveImage } from '../src/services/mediaStorage.js';

const live = process.env.TEST_MINIO === 'true';
test('migration and private reads on temporary local tables with ' + (live ? 'MinIO' : 'in-memory objects'), async () => {
  for (const key of ['MAX_BYTES','MAX_CLASS_A','MAX_CLASS_B','READS_PER_MINUTE','GUEST_READS_PER_MINUTE','UPLOADS_PER_MINUTE']) {
    delete process.env['MEDIA_' + key];
  }
  const db = new URL(process.env.DATABASE_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(db.hostname) && ['/orvexa_dev','/orvexa_auth_staging_test'].includes(db.pathname));
  const pool = getPool();
  const client = await pool.connect();
  const run = client.query.bind(client);
  const objects = new Map();
  mock.method(pool, 'query', run);
  if (live) {
    assert.ok(usingMinio(), 'Use development settings and MEDIA_STORAGE=minio');
    const send = S3Client.prototype.send;
    mock.method(S3Client.prototype, 'send', async function (command) {
      const { Bucket, Key } = command.input;
      assert.equal(Bucket, 'orvexa-media-local');
      assert.equal((await this.config.endpoint()).hostname, '127.0.0.1');
      const result = await send.call(this, command);
      if (command instanceof PutObjectCommand) objects.set(Key, this);
      return result;
    });
  } else {
    mock.method(S3Client.prototype, 'send', async command => {
      const { Key, Body } = command.input;
      if (command instanceof PutObjectCommand) return objects.set(Key, Body);
      return { Body: { transformToByteArray: async () => objects.get(Key) } };
    });
    Object.assign(process.env, {
      APP_ENV: 'staging', RENDER_SERVICE_NAME: 'orvexa-staging', MEDIA_STORAGE: 'r2',
      R2_BUCKET: 'orvexa-media-staging', R2_ACCOUNT_ID: '0'.repeat(32),
      R2_ACCESS_KEY_ID: 'fake', R2_SECRET_ACCESS_KEY: 'fake',
    });
  }
  let server;
  try {
    await run('BEGIN');
    for (const table of ['auth_sessions','media_usage','media_objects','media_rate_limits','users','circles','circle_memberships','posts','discussions','user_content_drafts',
      'knowledge_articles','knowledge_drafts','knowledge_versions','messages','message_reads','saves','conversations','conversation_participants']) {
      await run(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING INDEXES)`);
    }
    mock.method(pool, 'connect', async () => ({
      query: (sql, params) => run(({ BEGIN: 'SAVEPOINT message', COMMIT: 'RELEASE SAVEPOINT message',
        ROLLBACK: 'ROLLBACK TO SAVEPOINT message' })[sql] || sql, params),
      release() {},
    }));
    const bucket = live ? 'orvexa-media-local' : 'orvexa-media-staging';
    await run('INSERT INTO media_usage(bucket,reconciled_at) VALUES ($1,now())',[bucket]);
    const [owner, viewer, stranger, circle, direct, group] = Array.from({length:6}, () => randomUUID());
    for (const id of [viewer,owner,stranger]) {
      await run("INSERT INTO users (id,username,email,password_hash,display_name) VALUES ($1,$2,$2,'x','Tester')",[id,id]);
    }
    const jpeg = await sharp({create:{width:8,height:6,channels:3,background:'blue'}}).jpeg().toBuffer();
    const data = 'data:image/jpeg;base64,' + jpeg.toString('base64');
    await run("INSERT INTO circles (id, owner_id, name, slug, description, visibility, avatar) VALUES ($1,$2,'a','a','a','private',$3)", [circle,owner,data]);
    await run('INSERT INTO circle_memberships (circle_id,user_id) VALUES ($1,$2)', [circle,viewer]);
    await run("INSERT INTO posts (author_id, circle_id, visibility, body, image_url) VALUES ($1,$2,'circle',$3,$4)", [owner,circle,'![pic]('+data+')',data]);
    await run("INSERT INTO conversations (id,type,circle_id) VALUES ($1,'direct',NULL),($2,'circle_group',$3)", [direct,group,circle]);
    await run('INSERT INTO conversation_participants (conversation_id,user_id) VALUES ($1,$2)',[direct,viewer]);
    await run("INSERT INTO messages (conversation_id,sender_id,body,attachments) VALUES ($1,$2,'photo',$3),($4,$2,'photo',$3)",[direct,owner,JSON.stringify([{url:data}]),group]);
    await run('INSERT INTO knowledge_drafts (author_id,body) VALUES ($1,$2)',[owner,JSON.stringify([{type:'image',content:data}])]);
    await run("INSERT INTO users (id,username,email,password_hash,display_name,avatar) VALUES ($1,'avatar','avatar','x','Test',$2)",[randomUUID(),data]);
    await run("INSERT INTO discussions (author_id,title,body,image_url) VALUES ($1,'title','hello',$2)",[owner,data]);
    await run("INSERT INTO user_content_drafts (author_id,content_type,image_url) VALUES ($1,'post',$2)",[owner,data]);
    await run("INSERT INTO knowledge_articles (author_id,title,summary,cover_image) VALUES ($1,'title','hello',$2)",[owner,data]);
    await run("INSERT INTO knowledge_versions (author_id,article_id,version_number,body) SELECT author_id,id,1,$1 FROM knowledge_articles",[JSON.stringify([{content:data}])]);
    await run("INSERT INTO saves (user_id,item_type,item_id,description,metadata) SELECT $1,'post',id,body,$2 FROM posts",[viewer,JSON.stringify({imageUrl:data})]);
    assert.deepEqual(await migrateMedia(), {total:11, failures:0});
    assert.equal(objects.size, 0);
    assert.deepEqual(await migrateMedia({apply:true}), {total:11, failures:0});
    assert.equal(objects.size, 11);
    assert.deepEqual(await migrateMedia({apply:true}), {total:0, failures:0});
    const {rows:[post]} = await run('SELECT * FROM posts');
    assert.equal(post.body, '![pic]('+post.image_url+')');
    assert.deepEqual(await readImage(post.image_url), jpeg);
    const {rows:[saved]} = await run('SELECT * FROM saves');
    assert.ok(await canRead('saved',saved.id,viewer,saved.metadata.imageUrl));
    assert.ok(!await canRead('saved',saved.id,stranger,saved.metadata.imageUrl));
    const {rows:[draft]} = await run('SELECT body FROM knowledge_drafts');
    assert.ok(!await canRead('content',owner,viewer,draft.body[0].content));
    assert.ok(await canRead('content',owner,owner,draft.body[0].content));
    const {rows:[article]} = await run('SELECT cover_image FROM knowledge_articles');
    assert.ok(await canRead('content',owner,null,article.cover_image));
    const {rows:[branding]} = await run('SELECT avatar FROM circles');
    for (const [kind,scope,path] of [['content',owner,post.image_url],['branding',circle,branding.avatar]]) {
      assert.ok(await canRead(kind,scope,viewer,path));
      assert.ok(!await canRead(kind,scope,stranger,path));
      assert.ok(!await canRead(kind,scope,null,path));
    }
    const {rows:messages} = await run('SELECT * FROM messages');
    for (const m of messages) {
      assert.ok(await canRead('chat',m.conversation_id,viewer,m.attachments[0].url));
      assert.ok(!await canRead('chat',m.conversation_id,stranger,m.attachments[0].url));
    }
    // Exercise the same HTTP upload, message insert and authenticated GET as the browser.
    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    const request = async (path, id, upload = false) => fetch(base + path, {
      headers: { ...await sessionHeaders(id), 'Content-Type': 'image/jpeg' },
      ...(upload ? { method: 'POST', body: jpeg } : {}),
    });
    const { url } = await (await request('/media/content', viewer, true)).json();
    assert.match(url, /^\/media\/content\//);
    if (live) {
      const directRead = await fetch('http://127.0.0.1:9000/orvexa-media-local' + url);
      assert.equal(directRead.status, 403);
    }
    assert.equal((await request(url, viewer)).status, 200);
    assert.equal((await request(url, stranger)).status, 404);
    const send = '/conversations/' + group + '/messages';
    assert.equal((await request(send, stranger, true)).status, 404);
    const response = await request(send, viewer, true);
    assert.equal(response.status, 201);
    const {message} = await response.json();
    const photo = message.attachments[0].url;
    assert.deepEqual(Buffer.from(await (await request(photo, viewer)).arrayBuffer()), jpeg);
    assert.equal((await request(photo, stranger)).status, 404);
    await run('DELETE FROM circle_memberships');
    assert.equal((await request(photo, viewer)).status, 404);
    assert.ok(!await canRead('saved',saved.id,viewer,saved.metadata.imageUrl));
    await run('UPDATE messages SET deleted_at=NOW() WHERE conversation_id=$1',[direct]);
    for (const m of messages) assert.ok(!await canRead('chat',m.conversation_id,viewer,m.attachments[0].url));
    assert.ok(!await canRead('content',owner,viewer,post.image_url));
    await run('UPDATE circles SET owner_id=$1',[stranger]);
    assert.ok(!await canRead('content',owner,owner,post.image_url));
    await run("UPDATE posts SET circle_id=NULL, visibility='public'");
    assert.ok(await canRead('content',owner,null,post.image_url));

    const current = await mediaUsage();
    assert.equal(current.used.writes, 13);
    assert.equal(current.used.reads, 14);
    assert.equal(current.used.storage, 13 * jpeg.length);
    const upload = () => request('/media/content', viewer, true);
    process.env.MEDIA_MAX_BYTES = String(current.used.storage + jpeg.length - 1);
    assert.equal((await upload()).status, 507);
    delete process.env.MEDIA_MAX_BYTES;
    process.env.MEDIA_MAX_CLASS_A = '13';
    assert.equal((await upload()).status, 429);
    await assert.rejects(reconcileMedia(true), {status: 429});
    delete process.env.MEDIA_MAX_CLASS_A;
    process.env.MEDIA_MAX_CLASS_B = '14';
    assert.equal((await request(url, viewer)).status, 429);
    await assert.rejects(saveImage('content', owner, jpeg, 'image/jpeg', {verify:true}), {status:429});
    delete process.env.MEDIA_MAX_CLASS_B;
    process.env.MEDIA_READS_PER_MINUTE = '2';
    process.env.MEDIA_UPLOADS_PER_MINUTE = '2';
    assert.equal((await request(url, viewer)).status, 429);
    assert.equal((await upload()).status, 429);
    delete process.env.MEDIA_READS_PER_MINUTE;
    delete process.env.MEDIA_UPLOADS_PER_MINUTE;
    assert.deepEqual((await mediaUsage()).used,current.used);
    assert.equal(objects.size,13);
    process.env.MEDIA_GUEST_READS_PER_MINUTE = '1';
    assert.equal((await fetch(base + post.image_url)).status,200);
    assert.equal((await fetch(base + post.image_url, { headers: { 'X-Guest-Preview-Token': 'changed' } })).status,429);

    await run("UPDATE users SET platform_role='admin' WHERE id=$1",[owner]);
    const mode = async (id, value) => fetch(base + '/admin/media', {
      method: 'PATCH', headers: {...await sessionHeaders(id), 'Content-Type':'application/json'},
      body: JSON.stringify({mode:value}),
    });
    assert.equal((await request('/admin/media', viewer)).status,403);
    assert.equal((await (await request('/admin/media', owner)).json()).mode, 'normal');
    assert.equal((await mode(viewer, 'paused')).status,403);
    assert.equal((await mode(owner, 'read-only')).status,200);
    assert.equal((await upload()).status,503);
    assert.equal((await request(url, viewer)).status,200);
    assert.equal((await mode(owner, 'paused')).status,200);
    assert.equal((await request(url, viewer)).status,503);
    assert.equal((await upload()).status,503);
    assert.equal(await reconcileMedia(true),false);
    assert.equal((await mode(owner, 'normal')).status,200);
    await run("UPDATE media_usage SET period_start = current_date - 60");
    assert.deepEqual((await mediaUsage()).used,{storage:current.used.storage,writes:0,reads:0});
    if (live) {
      await run("UPDATE media_usage SET storage_bytes=0");
      assert.ok(await reconcileMedia(true));
      const after = await mediaUsage();
      assert.ok(after.used.storage >= current.used.storage);
      assert.ok(after.used.writes >= 1);
    }
    await run('DELETE FROM media_usage');
    assert.equal((await upload()).status,503);
    assert.equal((await request(url, viewer)).status,503);
  } finally {
    server?.close();
    await run('ROLLBACK');
    mock.restoreAll();
    client.release();
    await closePool();
    if (live) {
      for (const [Key, storage] of objects) {
        await storage.send(new DeleteObjectCommand({ Bucket: 'orvexa-media-local', Key }));
      }
    }
  }
});

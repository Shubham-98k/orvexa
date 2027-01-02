import cookieParser from 'cookie-parser';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import router from '../src/routes/apiRoutes.js';
import { query, closePool } from '../src/db/client.js';
import { sessionHeaders } from './sessionHeaders.js';

test('comments, replies, independent likes and signed votes survive API reloads', async t => {
  const db = process.env.DATABASE_URL && new URL(process.env.DATABASE_URL);
  if (!db || !['localhost', '127.0.0.1'].includes(db.hostname) || !['/orvexa_dev','/orvexa_auth_staging_test'].includes(db.pathname)) {
    return t.skip('Requires local orvexa_dev database');
  }
  const events = [];
  const app = express().use(cookieParser()).use(express.json()).use(router);
  app.set('io', { to: rooms => ({ emit: name => events.push({ rooms, name }) }) });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const users = [];
  t.after(async () => {
    server.close();
    try {
      await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [users]);
    } finally {
      await closePool();
    }
  });
  for (let i = 0; i < 3; i++) {
    const name = 'test_' + randomUUID().slice(0, 8);
    const result = await query(
      `INSERT INTO users(username, email, password_hash, display_name, initials, avatar_color)
       VALUES ($1, $2, 'test', 'Test', 'T', 'blue') RETURNING id`, [name, name + '@example.com']
    );
    users.push(result.rows[0].id);
  }
  const [owner, viewer, another] = users;
  async function api(path, body, user = owner, expected, method) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: method ?? (body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(user && await sessionHeaders(user)) },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    assert.ok(expected ? res.status === expected : res.ok, path + ' ' + res.status + ' ' + text.slice(0, 250));
    return JSON.parse(text);
  }
  const create = async sql => (await query(sql + ' RETURNING id', [owner])).rows[0].id;
  const post = await create("INSERT INTO posts(author_id, body) VALUES ($1, 'Test')");
  const discussion = await create("INSERT INTO discussions(author_id, title, body) VALUES ($1, 'Test', 'Test')");
  const article = await create("INSERT INTO knowledge_articles(author_id, title, summary) VALUES ($1, 'Test', 'Test')");
  const other = await create("INSERT INTO knowledge_articles(author_id, title, summary) VALUES ($1, 'Other', 'Test')");

  for (const [path, suffix, collection] of [
    ['/posts/' + post, '/replies', 'replies'],
    ['/discussions/' + discussion, '/contributions', 'contributions'],
    ['/knowledge/' + article, '/comments', 'comments'],
  ]) {
    const endpoint = path + suffix;
    const thread = collection === 'contributions';
    const parentKey = thread ? 'parentContributionId' : 'parentReplyId';
    await api(endpoint, { body: 'Anonymous' }, null, 401);
    events.length = 0;
    const first = await api(endpoint, { body: 'First' });
    const parent = first.reply ?? first.contribution;
    assert.equal(events.length, 0);
    const second = await api(endpoint, { body: 'Child', [parentKey]: parent.id }, viewer);
    const child = second.reply ?? second.contribution;
    assert.equal(child[parentKey], parent.id);
    const [, resource, targetId] = path.split('/');
    const targetType = { posts: 'post', discussions: 'discussion', knowledge: 'knowledge' }[resource];
    const reportType = { posts: 'post_reply', discussions: 'contribution', knowledge: 'knowledge_comment' }[resource];
    const payload = { targetType: reportType, targetId: child.id, reason: 'Spam' };
    await api('/reports', payload, viewer, 400);
    const { report } = await api('/reports', payload, owner, 201);
    assert.equal(report.targetType, reportType);
    assert.equal(report.targetId, child.id);
    await query('DELETE FROM reports WHERE id = $1', [report.id]);
    const notices = async user => (await api('/notifications', undefined, user)).notifications
      .filter(n => n.targetId === targetId && n.targetType === targetType);
    assert.deepEqual(events, [{ rooms: ['user:' + owner], name: 'notification_created' }]);
    assert.deepEqual((await notices(owner)).map(n => n.commentId), [child.id]);
    assert.equal(second.notifiedUsers, undefined);
    const nested = await api(endpoint, { body: 'Nested', [parentKey]: child.id }, another);
    const nestedId = (nested.reply ?? nested.contribution).id;
    assert.deepEqual(new Set(events.at(-1).rooms), new Set(['user:' + viewer, 'user:' + owner]));
    assert.deepEqual((await notices(viewer)).map(n => n.commentId), [nestedId]);
    assert.equal((await notices(another)).length, 0);
    const read = async (id, user) => {
      const result = await api(path, undefined, user);
      return id ? result[collection].find(row => row.id === id) : result.discussion;
    };
    if (thread) {
      assert.equal(router.stack.some(layer => layer.route?.path === '/discussions/:rootId/contributions/:commentId/like'), false);
    } else {
      for (const item of [parent, child]) {
        const like = endpoint + '/' + item.id + '/like';
        await api(like, {}, null, 401);
        assert.deepEqual(await api(like, {}, viewer), { hasLiked: true, likeCount: 1 });
        assert.equal((await read(item.id, viewer)).hasLiked, true);
        assert.equal((await read(item.id, owner)).hasLiked, false);
        assert.equal((await api(like, {})).likeCount, 2);
        assert.deepEqual(await api(like, {}), { hasLiked: false, likeCount: 1 });
      }
      for (const [recipient, likedId] of [[owner, parent.id], [viewer, child.id]]) {
        const rows = await notices(recipient);
        assert.deepEqual(rows.filter(n => n.type === 'like').map(n => n.commentId), [likedId]);
        assert.ok(rows.every(n => n.actorId !== recipient && !n.isRead));
      }
    }
    await query(`UPDATE users SET notification_preferences = '{"likes":false,"replies":false}' WHERE id = $1`, [another]);
    const before = events.length;
    if (!thread) await api(endpoint + '/' + nestedId + '/like', {});
    await api(endpoint, { body: 'Muted', [parentKey]: nestedId });
    assert.equal(events.length, before);
    await query(`UPDATE users SET notification_preferences = '{}' WHERE id = $1`, [another]);
    assert.equal((await notices(another)).length, 0);
    if (thread) {
      const upvotes = async user => (await notices(user)).filter(n => n.type === 'upvote');
      const start = events.length;
      for (const id of [null, parent.id, child.id]) {
        const vote = (id ? endpoint + '/' + id : path) + '/vote';
        await api(vote, {}, viewer, 400);
        await api(vote, { direction: 2 }, viewer, 400);
        for (const [direction, score] of [[-1, -1], [1, 1], [1, 0]]) {
          await api(vote, { direction }, viewer);
          const expected = id === child.id ? 0 : 1;
          if (direction === -1) assert.equal((await upvotes(owner)).filter(n => n.commentId === id).length, 0);
          if (score === 1) assert.equal((await upvotes(owner)).filter(n => n.commentId === id).length, expected);
          const saved = await read(id, viewer);
          assert.equal(saved.votes, score);
          assert.equal(saved.viewerVote, score);
          if (id) assert.ok(!('likeCount' in saved) && !('hasLiked' in saved));
        }
      }
      assert.equal(events.length, start + 2);
      assert.equal((await upvotes(viewer)).length, 0);
      const replyVote = endpoint + '/' + child.id + '/vote';
      const result = await api(replyVote, { direction: 1 }, another);
      assert.equal(result.notifiedUsers, undefined);
      assert.deepEqual(events.at(-1), { rooms: ['user:' + viewer], name: 'notification_created' });
      const [notice] = await upvotes(viewer);
      assert.equal(notice.commentId, child.id);
      assert.match(notice.title, /upvoted your reply/);
      assert.ok((await api('/dashboard/overview', undefined, viewer)).recentActivity.some(n => n.id === notice.id));
      await api(replyVote, { direction: 1 }, another);
      await api(replyVote, { direction: 1 }, another);
      assert.equal((await upvotes(viewer)).length, 1);
      await query(`UPDATE users SET notification_preferences = '{"likes":false}' WHERE id = $1`, [another]);
      const beforeMuted = events.length;
      await api(endpoint + '/' + nestedId + '/vote', { direction: 1 }, owner);
      assert.equal(events.length, beforeMuted);
      await query(`UPDATE users SET notification_preferences = '{}' WHERE id = $1`, [another]);
      assert.equal((await upvotes(another)).length, 0);
      await query("UPDATE discussion_contributions SET status = 'removed' WHERE id = $1", [child.id]);
      assert.equal((await upvotes(viewer)).length, 0);
    }
    if (collection === 'comments') {
      assert.equal((await api(path)).article.commentCount, 4);
      await api(endpoint, { body: '  ' }, owner, 400);
      await api('/knowledge/' + other + '/comments', { body: 'Wrong', parentReplyId: parent.id }, owner, 404);
      await query("UPDATE knowledge_articles SET visibility = 'followers' WHERE id = $1", [article]);
      await api(endpoint, { body: 'Private' }, viewer, 404);
      await api(endpoint + '/' + child.id + '/like', {}, viewer, 404);
    }
  }

  await api('/posts/' + post + '/like', {}, viewer);
  await api('/knowledge/' + other + '/helpful', {}, viewer);
  await api('/users/' + owner + '/follow', {}, viewer);
  const inbox = await api('/notifications');
  assert.ok(inbox.notifications.some(n => n.type === 'like' && !n.commentId && n.targetId === post));
  assert.ok(inbox.notifications.some(n => n.type === 'like' && n.targetId === other));
  assert.ok(inbox.notifications.some(n => n.type === 'follow' && n.actorId === viewer && n.actorUsername));
  await query(`INSERT INTO notifications (recipient_id, type, title, target_id, target_type)
               VALUES ($1, 'comment', 'Ambiguous legacy entry', $2, 'post')`, [owner, post]);
  const refreshed = await api('/notifications');
  assert.equal(refreshed.unreadCount, inbox.unreadCount);
  assert.deepEqual(refreshed.notifications, inbox.notifications);

  // Task 6: notification read and access-control tests
  const ownerNotice = refreshed.notifications.find(
    n => n.type === 'like' && !n.commentId && n.targetId === post
  );
  assert.ok(ownerNotice, 'Expected an unread post-like notification');

  // Owner can mark their own notification as read.
  await api('/notifications/' + ownerNotice.id + '/read', undefined, owner, undefined, 'PATCH');

  const afterRead = await api('/notifications');
  assert.equal(afterRead.unreadCount, refreshed.unreadCount - 1);
  assert.equal(
    afterRead.notifications.find(n => n.id === ownerNotice.id).isRead,
    true
  );
  // Verify unread count includes notifications beyond the 50-item list limit.
  await query(
    `INSERT INTO notifications (recipient_id, type, title)
     SELECT $1, 'mention', 'Unread test notification ' || n
     FROM generate_series(1, 55) AS n`,
    [owner]
  );

  const afterBulkInsert = await api('/notifications');
  assert.equal(afterBulkInsert.notifications.length, 50);
  assert.equal(afterBulkInsert.unreadCount, afterRead.unreadCount + 55);

  // Another account cannot mark the owner's notification as read.
  await api('/notifications/' + ownerNotice.id + '/read', undefined, viewer, 404, 'PATCH');

  const afterUnauthorizedAttempt = await api('/notifications');
  assert.equal(afterUnauthorizedAttempt.unreadCount, afterBulkInsert.unreadCount);
  // Owner can mark all their remaining notifications as read.
  await api('/notifications/read-all', {}, owner);

  const afterReadAll = await api('/notifications');
  assert.equal(afterReadAll.unreadCount, 0);
  assert.ok(afterReadAll.notifications.every(n => n.isRead));
});

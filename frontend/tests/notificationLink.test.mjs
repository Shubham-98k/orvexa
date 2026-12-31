import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationLink } from '../src/utils/notificationLink.js';

test('comment links keep both the content ID and the exact thread target', () => {
  for (const [targetType, path] of [['post', 'posts'], ['knowledge', 'knowledge'], ['discussion', 'discussions']]) {
    assert.equal(notificationLink({ targetType, targetId: 'root', commentId: 'nested' }), '/' + path + '/root#comment-nested');
    assert.equal(notificationLink({ targetType, targetId: 'root' }), null);
  }
});

test('upvotes link to their discussion or directly to the voted comment or reply', () => {
  const vote = { type: 'upvote', targetType: 'discussion', targetId: 'topic' };
  assert.equal(notificationLink(vote), '/discussions/topic');
  assert.equal(notificationLink({ ...vote, commentId: 'child' }), '/discussions/topic#comment-child');
  assert.equal(notificationLink({ ...vote, type: 'contribution' }), null);
});

test('other activity links open the right destination without linking deleted content', () => {
  assert.equal(notificationLink({ type: 'follow', actorUsername: 'alex' }), '/profile/alex');
  assert.equal(notificationLink({ type: 'like', targetType: 'post', targetId: 'p' }), '/posts/p');
  assert.equal(notificationLink({ type: 'like', targetType: 'knowledge', targetId: 'k' }), '/knowledge/k');
  assert.equal(notificationLink({ type: 'circle_join', targetType: 'circle', targetId: 'c' }), '/circles/c');
  assert.equal(notificationLink({ type: 'content_deleted', targetType: 'post', targetId: 'p' }), null);
});

import assert from 'node:assert/strict';
import { authorizeCircleContentSql } from '../src/repositories/contentAccess.js';
import { withinDirectMessageEditWindow } from '../src/controllers/messageController.js';

const runTests = async () => {
  const allowedFollowerPost = await authorizeCircleContentSql({
    circleId: null,
    userId: '00000000-0000-4000-8000-000000000001',
    contentType: 'post',
    visibility: 'followers',
  });
  assert.equal(allowedFollowerPost.visibility, 'followers');
  assert.equal(allowedFollowerPost.error, undefined);

  const invalidDiscussionVisibility = await authorizeCircleContentSql({
    circleId: null,
    userId: '00000000-0000-4000-8000-000000000001',
    contentType: 'discussion',
    visibility: 'followers',
  });
  assert.equal(invalidDiscussionVisibility.status, 400);

  const invalidCircleId = await authorizeCircleContentSql({
    circleId: 'not-a-uuid',
    userId: '00000000-0000-4000-8000-000000000001',
    contentType: 'post',
    visibility: 'public',
  });
  assert.equal(invalidCircleId.status, 400);

  assert.equal(
    withinDirectMessageEditWindow({ createdAt: new Date(1_000) }, 61_000),
    true,
    'Direct messages are editable at the one-minute boundary'
  );
  assert.equal(
    withinDirectMessageEditWindow({ createdAt: new Date(1_000) }, 61_001),
    false,
    'Direct messages are not editable after one minute'
  );
  assert.equal(
    withinDirectMessageEditWindow({ createdAt: new Date(62_000) }, 61_000),
    false,
    'Future-dated messages are not editable'
  );

  console.log('SQL-backed Circle visibility and messaging checks passed.');
};

runTests().catch((error) => {
  console.error('Test failed:', error);
  process.exitCode = 1;
});

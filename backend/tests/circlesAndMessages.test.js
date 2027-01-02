import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { authorizeCircleContentSql } from '../src/repositories/contentAccess.js';
import { withinDirectMessageEditWindow } from '../src/controllers/messageController.js';
import {
  canLeaveCircle,
  canManageCircle,
  canModerateCircle,
  transferCircleOwnershipWithTransaction,
} from '../src/controllers/circleController.js';
import {
  canViewCircle,
  getCircleContent,
} from '../src/controllers/circleCommunityController.js';
import { getAuthorizedConversation } from '../src/repositories/messageRepo.js';

const ownerId = '00000000-0000-4000-8000-000000000001';
const targetOwnerId = '00000000-0000-4000-8000-000000000002';
const circleId = '00000000-0000-4000-8000-000000000003';

const ownershipTransferClient = ({
  circleOwnerId = ownerId,
  targetStatus = 'active',
  previousOwnerMembership = { role: 'owner', status: 'active' },
  ownerUpdateRowCount = 1,
  failAt = null,
} = {}) => {
  const queries = [];
  return {
    queries,
    async query(text, params) {
      queries.push({ text, params });
      if (failAt && text.includes(failAt)) throw new Error('Injected transaction failure');
      if (text.includes('FROM circles') && text.includes('FOR UPDATE')) {
        return { rows: [{ id: circleId, ownerId: circleOwnerId }] };
      }
      if (text.includes('FROM circle_memberships') && params[1] === targetOwnerId) {
        return { rows: [{ role: 'member', status: targetStatus }] };
      }
      if (text.includes('FROM circle_memberships') && params[1] === ownerId) {
        return { rows: previousOwnerMembership ? [previousOwnerMembership] : [] };
      }
      if (text.includes("SET owner_id = $2")) {
        return {
          rows: ownerUpdateRowCount === 0 ? [] : [{ id: circleId }],
          rowCount: ownerUpdateRowCount,
        };
      }
      if (text.includes("SET role = 'owner'")) return { rows: [], rowCount: 1 };
      if (text.includes("SET role = 'admin'")) return { rows: [], rowCount: 1 };
      if (text.includes('INSERT INTO circle_moderation_actions')) return { rows: [], rowCount: 1 };
      throw new Error(`Unexpected ownership transfer query: ${text}`);
    },
  };
};

const transactionRunner = (client, state = {}) => async (callback) => {
  try {
    const result = await callback(client);
    state.committed = true;
    return result;
  } catch (error) {
    state.rolledBack = true;
    throw error;
  }
};

const runTests = async () => {
  assert.equal(canManageCircle('owner'), true);
  assert.equal(canManageCircle('admin'), true);
  assert.equal(canManageCircle('moderator'), false);
  assert.equal(canManageCircle('member'), false);

  assert.equal(canModerateCircle('owner'), true);
  assert.equal(canModerateCircle('admin'), true);
  assert.equal(canModerateCircle('moderator'), true);
  assert.equal(canModerateCircle('member'), false);

  assert.equal(
    canLeaveCircle({ ownerId: ownerId }, { userId: ownerId, role: 'admin' }),
    false,
    'An owner cannot leave even if the owner membership role is inconsistent'
  );
  assert.equal(
    canLeaveCircle(
      { ownerId: targetOwnerId },
      { userId: ownerId, role: 'admin', status: 'active' }
    ),
    true
  );

  assert.equal(
    canViewCircle({ status: 'active', visibility: 'private', ownerId: targetOwnerId }, null, ownerId),
    false
  );
  assert.equal(
    canViewCircle({ status: 'active', visibility: 'hidden', ownerId: targetOwnerId }, null, ownerId),
    false
  );
  assert.equal(
    canViewCircle(
      { status: 'active', visibility: 'private', ownerId: targetOwnerId },
      { status: 'active' },
      ownerId
    ),
    true
  );
  assert.equal(
    canViewCircle({ status: 'active', visibility: 'public', ownerId: targetOwnerId }, null, ownerId),
    true
  );

  for (const [contentType, alias] of [
    ['post', 'p'],
    ['discussion', 'd'],
    ['knowledge', 'k'],
  ]) {
    const visitorQueries = [];
    await getCircleContent(contentType, circleId, null, {
      limit: 20,
      executeQuery: async (text) => {
        visitorQueries.push(text);
        return text.includes('COUNT(*)')
          ? { rows: [{ total: 0 }] }
          : { rows: [] };
      },
    });
    assert.match(
      visitorQueries[0],
      new RegExp(`AND ${alias}\\.visibility = 'public'`)
    );

    const memberQueries = [];
    await getCircleContent(contentType, circleId, 'member', {
      limit: 20,
      executeQuery: async (text) => {
        memberQueries.push(text);
        return text.includes('COUNT(*)')
          ? { rows: [{ total: 0 }] }
          : { rows: [] };
      },
    });
    assert.doesNotMatch(
      memberQueries[0],
      /AND (p|d|k)\.visibility = 'public'/
    );
  }

  for (const contentType of ['post', 'discussion', 'knowledge']) {
    const privateCircleAccess = await authorizeCircleContentSql({
      circleId,
      userId: ownerId,
      contentType,
      visibility: 'circle',
    }, async () => ({
      rows: [{
        id: circleId,
        name: 'Private Circle',
        circleVisibility: 'private',
        settings: {},
        ownerId: targetOwnerId,
        membershipRole: null,
        membershipStatus: 'banned',
      }],
    }));
    assert.equal(privateCircleAccess.status, 403, `${contentType} must reject banned non-members`);

    const activeMemberAccess = await authorizeCircleContentSql({
      circleId,
      userId: ownerId,
      contentType,
      visibility: 'circle',
    }, async () => ({
      rows: [{
        id: circleId,
        name: 'Private Circle',
        circleVisibility: 'private',
        settings: {},
        ownerId: targetOwnerId,
        membershipRole: 'member',
        membershipStatus: 'active',
      }],
    }));
    assert.equal(activeMemberAccess.visibility, 'circle', `${contentType} should allow active members`);
  }

  const circleConversation = {
    id: '00000000-0000-4000-8000-000000000004',
    type: 'circle_group',
    circleId,
    createdBy: ownerId,
    lastMessage: '',
    lastMessageSenderId: null,
    lastMessageId: null,
    lastMessageAt: null,
    settings: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    participants: [targetOwnerId],
    mutedBy: [],
  };
  const conversationQuery = async () => ({
    rows: [{
      ...circleConversation,
      circle_id: circleId,
      circle_name: 'Circle',
      circle_status: 'active',
      membership_role: 'member',
      membership_status: 'active',
      muted_until: null,
    }],
  });
  const bannedConversation = await getAuthorizedConversation(
    circleConversation.id,
    ownerId,
    {
      executeQuery: async () => ({
        rows: [{
          ...circleConversation,
          circle_id: circleId,
          circle_name: 'Circle',
          circle_status: 'active',
          membership_role: 'member',
          membership_status: 'banned',
          muted_until: null,
        }],
      }),
    }
  );
  assert.deepEqual(bannedConversation, { error: 'Conversation not found', status: 404 });

  const removedConversation = await getAuthorizedConversation(
    circleConversation.id,
    ownerId,
    {
      executeQuery: async () => ({
        rows: [{
          ...circleConversation,
          circle_id: circleId,
          circle_name: 'Circle',
          circle_status: 'active',
          membership_role: 'member',
          membership_status: 'removed',
          muted_until: null,
        }],
      }),
    }
  );
  assert.deepEqual(removedConversation, { error: 'Conversation not found', status: 404 });

  const missingParticipantConversation = await getAuthorizedConversation(
    circleConversation.id,
    ownerId,
    { executeQuery: conversationQuery }
  );
  assert.deepEqual(missingParticipantConversation, { error: 'Conversation not found', status: 404 });

  const mutedConversation = await getAuthorizedConversation(
    circleConversation.id,
    targetOwnerId,
    {
      forSend: true,
      executeQuery: async () => ({
        rows: [{
          ...circleConversation,
          participants: [targetOwnerId],
          circle_id: circleId,
          circle_name: 'Circle',
          circle_status: 'active',
          membership_role: 'member',
          membership_status: 'active',
          muted_until: new Date(Date.now() + 60_000),
        }],
      }),
    }
  );
  assert.equal(mutedConversation.status, 403);
  assert.match(mutedConversation.error, /muted in this Circle/);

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

  const circleControllerSource = await readFile(
    new URL('../src/controllers/circleController.js', import.meta.url),
    'utf8'
  );
  const invitationListQuery = circleControllerSource.match(
    /export const getMyInvitations[\s\S]*?`([\s\S]*?)`[\s\S]*?res\.json/
  )?.[1];
  assert.ok(invitationListQuery, 'The invitee invitation-list query should be present');
  assert.match(
    invitationListQuery,
    /jsonb_build_object\([\s\S]*?'visibility', c\.visibility\) AS "circleId"/,
    'The invitee invitation-list response should expose circleId as a Circle object'
  );
  assert.doesNotMatch(
    invitationListQuery,
    /ci\.circle_id::text AS "circleId"/,
    'The invitee invitation-list response should not expose circleId as a string'
  );
  assert.doesNotMatch(
    invitationListQuery,
    /\) AS circle\b/,
    'The invitee invitation-list response should not return a redundant circle field'
  );

  const successfulClient = ownershipTransferClient();
  const successfulTransaction = {};
  const successfulResult = await transferCircleOwnershipWithTransaction(
    circleId,
    ownerId,
    targetOwnerId,
    transactionRunner(successfulClient, successfulTransaction)
  );
  assert.deepEqual(successfulResult, {
    success: true,
    ownerId: targetOwnerId,
    previousOwnerId: ownerId,
  });
  assert.equal(successfulTransaction.committed, true);
  assert.equal(successfulTransaction.rolledBack, undefined);
  assert.ok(successfulClient.queries.some(({ text }) =>
    text.includes("SET owner_id = $2") &&
    text.includes("WHERE id = $1 AND owner_id = $3")
  ));
  assert.ok(successfulClient.queries.some(({ text, params }) =>
    text.includes("SET role = 'owner'") && params[1] === targetOwnerId
  ));
  assert.ok(successfulClient.queries.some(({ text, params }) =>
    text.includes("SET role = 'admin'") && params[1] === ownerId
  ));

  const unauthorizedClient = ownershipTransferClient({ circleOwnerId: targetOwnerId });
  const unauthorizedResult = await transferCircleOwnershipWithTransaction(
    circleId,
    ownerId,
    targetOwnerId,
    transactionRunner(unauthorizedClient)
  );
  assert.deepEqual(unauthorizedResult, {
    error: 'Only the Circle owner can transfer ownership',
    status: 403,
  });
  assert.equal(
    unauthorizedClient.queries.some(({ text }) => text.includes('SET owner_id')),
    false
  );

  const invalidTargetClient = ownershipTransferClient({ targetStatus: 'banned' });
  const invalidTargetResult = await transferCircleOwnershipWithTransaction(
    circleId,
    ownerId,
    targetOwnerId,
    transactionRunner(invalidTargetClient)
  );
  assert.deepEqual(invalidTargetResult, {
    error: 'The new owner must be an active Circle member',
    status: 400,
  });
  assert.equal(
    invalidTargetClient.queries.some(({ text }) => text.includes('SET owner_id')),
    false
  );

  const selfTransferClient = ownershipTransferClient();
  const selfTransferResult = await transferCircleOwnershipWithTransaction(
    circleId,
    ownerId,
    ownerId,
    transactionRunner(selfTransferClient)
  );
  assert.deepEqual(selfTransferResult, {
    error: 'You already own this Circle',
    status: 400,
  });
  assert.equal(
    selfTransferClient.queries.some(({ text }) => text.includes('SET owner_id')),
    false
  );

  const invalidPreviousOwnerClient = ownershipTransferClient({
    previousOwnerMembership: null,
  });
  const invalidPreviousOwnerTransaction = {};
  const invalidPreviousOwnerResult = await transferCircleOwnershipWithTransaction(
    circleId,
    ownerId,
    targetOwnerId,
    transactionRunner(invalidPreviousOwnerClient, invalidPreviousOwnerTransaction)
  );
  assert.deepEqual(invalidPreviousOwnerResult, {
    error: 'Current owner membership is invalid',
    status: 409,
  });
  assert.equal(invalidPreviousOwnerTransaction.committed, true);
  assert.equal(invalidPreviousOwnerTransaction.rolledBack, undefined);
  assert.equal(
    invalidPreviousOwnerClient.queries.some(({ text }) => text.includes('UPDATE circles')),
    false
  );
  assert.equal(
    invalidPreviousOwnerClient.queries.some(({ text }) =>
      text.includes('UPDATE circle_memberships') ||
      text.includes('INSERT INTO circle_moderation_actions')
    ),
    false
  );

  const conflictingOwnerClient = ownershipTransferClient({
    ownerUpdateRowCount: 0,
  });
  const conflictingOwnerTransaction = {};
  const conflictingOwnerResult = await transferCircleOwnershipWithTransaction(
    circleId,
    ownerId,
    targetOwnerId,
    transactionRunner(conflictingOwnerClient, conflictingOwnerTransaction)
  );
  assert.deepEqual(conflictingOwnerResult, {
    error: 'Circle ownership changed before the transfer completed',
    status: 409,
  });
  assert.equal(conflictingOwnerTransaction.committed, true);
  assert.equal(conflictingOwnerTransaction.rolledBack, undefined);
  assert.ok(conflictingOwnerClient.queries.some(({ text }) =>
    text.includes('UPDATE circles') &&
    text.includes('SET owner_id = $2') &&
    text.includes('WHERE id = $1 AND owner_id = $3')
  ));
  assert.equal(
    conflictingOwnerClient.queries.some(({ text }) =>
      text.includes('UPDATE circle_memberships') ||
      text.includes('INSERT INTO circle_moderation_actions')
    ),
    false
  );

  const failingClient = ownershipTransferClient({
    failAt: "SET role = 'admin'",
  });
  const failedTransaction = {};
  await assert.rejects(
    transferCircleOwnershipWithTransaction(
      circleId,
      ownerId,
      targetOwnerId,
      transactionRunner(failingClient, failedTransaction)
    ),
    /Injected transaction failure/
  );
  assert.equal(failedTransaction.rolledBack, true);
  assert.equal(failedTransaction.committed, undefined);

  const routeSource = await readFile(
    new URL('../src/routes/apiRoutes.js', import.meta.url),
    'utf8'
  );
  assert.match(
    routeSource,
    /router\.post\('\/circles\/:circleId\/ownership-transfer', requireAuth, circleCtrl\.transferCircleOwnership\)/,
    'The ownership-transfer endpoint should be registered'
  );

  console.log('SQL-backed Circle visibility and messaging checks passed.');
};

runTests().catch((error) => {
  console.error('Test failed:', error);
  process.exitCode = 1;
});

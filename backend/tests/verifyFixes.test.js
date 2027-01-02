import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { issueGuestPreviewToken, requireGuestPreviewOrAuth } from '../src/middleware/guestPreview.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';
import { getUnifiedFeed } from '../src/controllers/feedController.js';
import { getAdminOverview } from '../src/controllers/adminController.js';
import { startConversation } from '../src/controllers/messageController.js';
import { createMarkAsReadController } from '../src/controllers/notificationController.js';

import {
  createDashboardDraft,
  getPendingDashboardAppeals,
  reviewDashboardAppeal,
  submitDashboardAppeal,
} from '../src/controllers/dashboardController.js';
import { changePassword } from '../src/controllers/authController.js';
import { updateAccountPrivacy } from '../src/controllers/userController.js';
import { calculateTrendingScore, interleaveFeedItems, normalizeFeedItem } from '../src/services/feedRankingService.js';

const response = () => ({
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
  setHeader() {},
});

const runTests = async () => {
  const token = issueGuestPreviewToken();
  assert.equal(jwt.decode(token).type, 'guest_preview');
  assert.ok(jwt.decode(token).createdAt <= Date.now());

  const expiredResponse = response();
  let expiredNextCalled = false;
  requireGuestPreviewOrAuth(
    { headers: { 'x-guest-preview-token': issueGuestPreviewToken(Date.now() - 125_000) }, user: null },
    expiredResponse,
    () => { expiredNextCalled = true; }
  );
  assert.equal(expiredNextCalled, false);
  assert.equal(expiredResponse.statusCode, 403);
  assert.equal(expiredResponse.body.code, 'GUEST_PREVIEW_EXPIRED');

  let authenticatedNextCalled = false;
  requireGuestPreviewOrAuth(
    { headers: {}, user: { id: 'user-id' } },
    response(),
    () => { authenticatedNextCalled = true; }
  );
  assert.equal(authenticatedNextCalled, true);

  const limiter = createRateLimiter({
    windowMs: 5000,
    max: 1,
    endpointName: 'test-limit',
    message: 'Limit reached',
  });
  let passed = 0;
  const limitedResponse = response();
  const limitedRequest = { headers: {}, ip: '192.168.1.100', user: null };
  limiter(limitedRequest, limitedResponse, () => { passed += 1; });
  limiter(limitedRequest, limitedResponse, () => { passed += 1; });
  assert.equal(passed, 1);
  assert.equal(limitedResponse.statusCode, 429);
  assert.equal(limitedResponse.body.code, 'RATE_LIMIT_EXCEEDED');

  const article = normalizeFeedItem({
    id: 'article', helpfulCount: 0, helpfulVotes: 20, savesCount: 0, saveCount: 10,
  }, 'knowledge');
  assert.equal(article.helpfulCount, 0);
  assert.equal(article.savesCount, 0);
  assert.equal(article.readTime, null);
  assert.equal(normalizeFeedItem({ id: 'post', likeCount: 0, likes: ['old'] }, 'post').likeCount, 0);

  const oldItem = {
    createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
    votes: 100,
    commentsCount: 20,
    contributorsCount: 10,
  };
  const recentItem = {
    createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    votes: 15,
    commentsCount: 5,
    contributorsCount: 4,
  };
  assert.ok(
    calculateTrendingScore(recentItem, 'discussion') > calculateTrendingScore(oldItem, 'discussion')
  );
  const interleavedTypes = interleaveFeedItems([
    { id: '1', type: 'post' },
    { id: '2', type: 'post' },
    { id: '3', type: 'post' },
    { id: '4', type: 'discussion' },
  ]).map(({ type }) => type);
  assert.equal(
    interleavedTypes.some((type, index) => (
      type === 'post' && interleavedTypes[index + 1] === 'post' && interleavedTypes[index + 2] === 'post'
    )),
    false
  );

  const followingResponse = response();
  await getUnifiedFeed(
    { query: { filter: 'following' }, user: null },
    followingResponse,
    (error) => { throw error; }
  );
  assert.equal(followingResponse.statusCode, 401);
  assert.equal(followingResponse.body.code, 'AUTHENTICATION_REQUIRED');

  const adminResponse = response();
  await getAdminOverview({ user: { platformRole: 'user' } }, adminResponse, (error) => { throw error; });
  assert.equal(adminResponse.statusCode, 403);

  const invalidDraftResponse = response();
  await createDashboardDraft(
    { body: { contentType: 'circle' }, user: { id: 'user-id' } },
    invalidDraftResponse,
    (error) => { throw error; }
  );
  assert.equal(invalidDraftResponse.statusCode, 400);

  const invalidAppealResponse = response();
  await submitDashboardAppeal(
    { body: { contentType: 'post', contentId: 'not-a-uuid', reason: 'Too short' }, user: { id: 'user-id' } },
    invalidAppealResponse,
    (error) => { throw error; }
  );
  assert.equal(invalidAppealResponse.statusCode, 400);

  const unauthorizedAppealsResponse = response();
  await getPendingDashboardAppeals(
    { user: { id: 'user-id', platformRole: 'user' } },
    unauthorizedAppealsResponse,
    (error) => { throw error; }
  );
  assert.equal(unauthorizedAppealsResponse.statusCode, 403);

  const unauthorizedAppealReviewResponse = response();
  await reviewDashboardAppeal(
    { params: { appealId: '00000000-0000-4000-8000-000000000001' }, body: { status: 'accepted' }, user: { platformRole: 'user' } },
    unauthorizedAppealReviewResponse,
    (error) => { throw error; }
  );
  assert.equal(unauthorizedAppealReviewResponse.statusCode, 403);

  const invalidPrivacyResponse = response();
  await updateAccountPrivacy(
    { body: { profileVisibility: 'everyone' }, user: { id: 'user-id' } },
    invalidPrivacyResponse,
    (error) => { throw error; }
  );
  assert.equal(invalidPrivacyResponse.statusCode, 400);

  const invalidPasswordResponse = response();
  await changePassword(
    { body: {}, user: { id: 'user-id' } },
    invalidPasswordResponse,
    (error) => { throw error; }
  );
  assert.equal(invalidPasswordResponse.statusCode, 400);

  const missingRecipientResponse = response();
  await startConversation({ body: {}, user: { id: 'user-id' } }, missingRecipientResponse, (error) => { throw error; });
  assert.equal(missingRecipientResponse.statusCode, 400);
  const selfConversationResponse = response();
  await startConversation(
    { body: { recipientId: 'user-id' }, user: { id: 'user-id' } },
    selfConversationResponse,
    (error) => { throw error; }
  );
  assert.equal(selfConversationResponse.statusCode, 400);

  let updatedUserId;
  let updatedNotificationId;
  const markAsRead = createMarkAsReadController(async (userId, notificationId) => {
    updatedUserId = userId;
    updatedNotificationId = notificationId;
    return true;
  });
  const markResponse = response();
  await markAsRead(
    { params: { id: 'notification-id' }, user: { id: 'recipient-id' } },
    markResponse,
    (error) => { throw error; }
  );
  assert.equal(updatedUserId, 'recipient-id');
  assert.equal(updatedNotificationId, 'notification-id');
  assert.equal(markResponse.body.success, true);

  console.log('All SQL-backed middleware and controller checks passed.');
};

runTests().catch((error) => {
  console.error('Test failed:', error);
  process.exitCode = 1;
});

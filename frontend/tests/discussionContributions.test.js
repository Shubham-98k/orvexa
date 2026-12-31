import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canReplyToContribution,
  getActiveContributionCounts,
  getChildContributions,
} from '../src/utils/discussionContributions.js';

const removedId = 'removed-parent';
const hiddenId = 'hidden-parent';

const contributions = [
  { id: removedId, status: 'removed', authorId: null, parentContributionId: null },
  { id: hiddenId, status: 'hidden', authorId: null, parentContributionId: null },
  { id: 'removed-child', status: 'active', authorId: 'author-1', parentContributionId: removedId },
  { id: 'hidden-child', status: 'active', authorId: 'author-2', parentContributionId: hiddenId },
  { id: 'active-root', status: 'active', authorId: 'author-1', parentContributionId: null },
  { id: 'active-child', status: 'active', authorId: 'author-2', parentContributionId: 'active-root' },
];

test('children remain attached to removed and hidden placeholders', () => {
  assert.deepEqual(
    getChildContributions(contributions, removedId).map(({ id }) => id),
    ['removed-child']
  );
  assert.deepEqual(
    getChildContributions(contributions, hiddenId).map(({ id }) => id),
    ['hidden-child']
  );
});

test('reply is allowed only for active contributions', () => {
  assert.equal(canReplyToContribution(contributions[0]), false);
  assert.equal(canReplyToContribution(contributions[1]), false);
  assert.equal(canReplyToContribution(contributions[2]), true);
});

test('contribution and contributor totals exclude removed and hidden placeholders', () => {
  assert.deepEqual(getActiveContributionCounts(contributions), {
    contributionCount: 4,
    contributorCount: 2,
  });
});

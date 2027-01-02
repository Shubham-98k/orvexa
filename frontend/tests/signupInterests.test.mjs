import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeSelectedTopics,
  saveOnboardingInterests,
  toggleTopicSelection,
} from '../src/utils/onboardingInterests.js';

test('continue with no topics selected (or skip) does not call PATCH /users/me', async () => {
  let patchCalls = 0;
  const result = await saveOnboardingInterests({
    selectedTopics: [],
    patchUserFn: async () => {
      patchCalls += 1;
      return { interests: [] };
    },
  });

  assert.equal(patchCalls, 0);
  assert.deepEqual(result, { skipped: true, savedInterests: null });
});

test('selecting React and guarding double-click sends one PATCH /users/me with {"interests":["React"]}', async () => {
  let selected = [];
  selected = toggleTopicSelection(selected, 'React');
  assert.deepEqual(selected, ['React']);

  const sentPayloads = [];
  let inFlight = false;

  const submitOnce = async () => {
    if (inFlight) return null;
    inFlight = true;
    try {
      return await saveOnboardingInterests({
        selectedTopics: selected,
        patchUserFn: async (payload) => {
          sentPayloads.push(payload);
          await new Promise((resolve) => setTimeout(resolve, 15));
          return { id: 'u1', interests: payload.interests };
        },
      });
    } finally {
      inFlight = false;
    }
  };

  const [first, second] = await Promise.all([submitOnce(), submitOnce()]);
  assert.equal(sentPayloads.length, 1);
  assert.deepEqual(sentPayloads[0], { interests: ['React'] });
  assert.deepEqual(first, { skipped: false, savedInterests: ['React'] });
  assert.equal(second, null);
});

test('response missing confirmed interests rejects and does not claim success', async () => {
  const selected = ['React'];
  await assert.rejects(
    () =>
      saveOnboardingInterests({
        selectedTopics: selected,
        patchUserFn: async () => ({ id: 'u1', username: 'ishaan' }),
      }),
    /confirm saved interests/i
  );
  assert.deepEqual(selected, ['React']);
});

test('network error preserves selected topics and allows Retry or Skip', async () => {
  const selected = normalizeSelectedTopics([' React ', 'react', 'Design']);
  assert.deepEqual(selected, ['React', 'Design']);

  let attempt = 0;
  const patchUserFn = async (payload) => {
    attempt += 1;
    if (attempt === 1) {
      throw new Error('Network error');
    }
    return { id: 'u1', interests: payload.interests };
  };

  await assert.rejects(
    () => saveOnboardingInterests({ selectedTopics: selected, patchUserFn }),
    /Network error/
  );
  // Selected topics remain intact for Retry
  assert.deepEqual(selected, ['React', 'Design']);

  const retried = await saveOnboardingInterests({ selectedTopics: selected, patchUserFn });
  assert.deepEqual(retried, { skipped: false, savedInterests: ['React', 'Design'] });
});

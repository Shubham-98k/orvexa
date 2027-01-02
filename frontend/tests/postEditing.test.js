import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePostEdit, postEditPresentation, submitPostEdit, mergePostResponse, createPostActionRunner } from '../src/services/postInteractions.js';

for (const [layout, presentation] of [['grid', 'modal'], ['single', 'inline'], ['library', 'inline']]) {
  test(`${layout}: reject blank edits and retain media after a confirmed save`, async () => {
    assert.equal(postEditPresentation(layout), presentation);
    for (const body of ['', '   ', '\n\t']) {
      assert.match(preparePostEdit('Title', body).error, /blank/i);
    }
    let stored = { id: 'p', title: 'Old', body: 'Old body', imageUrl: '/photo.jpg', caption: 'Photo' };
    const { payload } = preparePostEdit(' New title ', ' New body ');
    const response = await submitPostEdit(payload, async (patch) => {
      stored = { ...stored, ...patch };
      return { post: { id: stored.id, ...patch } };
    });
    const displayed = mergePostResponse({ id: 'p', imageUrl: '/photo.jpg', caption: 'Photo' }, response);
    const refreshed = { ...stored };
    assert.equal(displayed.body, 'New body');
    assert.equal(displayed.imageUrl, '/photo.jpg');
    assert.equal(displayed.caption, 'Photo');
    assert.equal(refreshed.body, 'New body');
    await assert.rejects(submitPostEdit(payload, async () => { throw new Error('offline'); }));
    assert.equal(stored.body, 'New body');
  });
}

test('like failure and save success remain independent in either direction', async () => {
  for (const failing of ['like', 'save']) {
    const run = createPostActionRunner();
    const state = { like: false, save: false, errors: {}, events: [] };
    const act = (action) => run(action, {
      confirmed: false,
      request: async () => {
        if (action === failing) throw new Error('offline');
        return action === 'like' ? { hasLiked: true } : { saved: true };
      },
      onPending: () => {},
      onError: (error) => { state.errors[action] = error; },
      onSuccess: (_result, value, added) => { state[action] = value; if (added) state.events.push(action); },
    });
    await Promise.all([act('like'), act('save')]);
    const succeeded = failing === 'like' ? 'save' : 'like';
    assert.equal(state[failing], false);
    assert.equal(state[succeeded], true);
    assert.match(state.errors[failing], /try again/i);
    assert.equal(state.errors[succeeded], null);
    assert.deepEqual(state.events, [succeeded]);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { updatePost } from '../src/controllers/postController.js';

test('post edits reject blank and non-string bodies before persistence', async () => {
  for (const body of ['', '  \n\t ', null, 42]) {
    const response = {
      code: null, data: null,
      status(code) { this.code = code; return this; },
      json(data) { this.data = data; return this; },
    };
    await updatePost({ body: { body } }, response, (error) => { throw error; });
    assert.equal(response.code, 400);
    assert.match(response.data.error, /blank/i);
  }
});

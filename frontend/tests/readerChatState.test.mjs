import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createReaderChatState,
  readerChatReducer,
} from '../src/components/knowledge/readerChatState.js';

const userMessage = (id, content = 'A question') => ({ id, role: 'user', content });

test('closing and reopening the widget preserves in-memory messages', () => {
  let state = createReaderChatState('user-1');
  state = readerChatReducer(state, { type: 'open' });
  state = readerChatReducer(state, {
    type: 'appendMessage',
    message: userMessage('message-1'),
  });

  state = readerChatReducer(state, { type: 'close' });
  assert.equal(state.isOpen, false);
  assert.deepEqual(state.messages, [userMessage('message-1')]);

  state = readerChatReducer(state, { type: 'open' });
  assert.equal(state.isOpen, true);
  assert.deepEqual(state.messages, [userMessage('message-1')]);
});

test('New Chat clears messages and pending errors without closing the widget', () => {
  let state = {
    ...createReaderChatState('user-1'),
    isOpen: true,
    messages: [userMessage('message-1')],
    pending: true,
    error: 'Request failed',
  };

  state = readerChatReducer(state, { type: 'newChat' });

  assert.equal(state.isOpen, true);
  assert.deepEqual(state.messages, []);
  assert.equal(state.pending, false);
  assert.equal(state.error, '');
});

test('sign-out clears conversation state', () => {
  let state = {
    ...createReaderChatState('user-1'),
    isOpen: true,
    messages: [userMessage('message-1')],
  };

  state = readerChatReducer(state, { type: 'accountChanged', accountId: null });

  assert.equal(state.accountId, null);
  assert.equal(state.isOpen, false);
  assert.deepEqual(state.messages, []);
});

test('switching accounts clears the previous account conversation', () => {
  let state = {
    ...createReaderChatState('user-1'),
    messages: [userMessage('message-1')],
  };

  state = readerChatReducer(state, { type: 'accountChanged', accountId: 'user-2' });

  assert.equal(state.accountId, 'user-2');
  assert.deepEqual(state.messages, []);
});

test('rejects duplicate IDs and malformed or unsupported messages', () => {
  let state = createReaderChatState('user-1');
  state = readerChatReducer(state, {
    type: 'appendMessage',
    message: userMessage('message-1'),
  });

  for (const message of [
    userMessage('message-1', 'Duplicate'),
    { id: 'message-2', role: 'system', content: 'Not a chat role' },
    { id: 'message-3', role: 'assistant', content: 22 },
    { id: 'message-4', role: 'user', content: '  ' },
    { role: 'user', content: 'Missing ID' },
  ]) {
    state = readerChatReducer(state, { type: 'appendMessage', message });
  }

  assert.deepEqual(state.messages, [userMessage('message-1')]);
});

test('failed requests remove the submitted user message without adding an assistant response', () => {
  let state = createReaderChatState('user-1');
  state = readerChatReducer(state, {
    type: 'appendMessage',
    message: userMessage('message-1'),
  });
  state = readerChatReducer(state, { type: 'requestStarted' });
  state = readerChatReducer(state, {
    type: 'requestFailed',
    messageId: 'message-1',
    error: 'Please retry.',
  });

  assert.equal(state.pending, false);
  assert.equal(state.error, 'Please retry.');
  assert.deepEqual(state.messages, []);
});

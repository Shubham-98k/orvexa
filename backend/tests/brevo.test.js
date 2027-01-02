import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmailSender } from '../src/services/email/brevo.js';

const env = {
  EMAIL_PROVIDER: 'brevo', APP_ENV: 'staging', NODE_ENV: 'production',
  BREVO_API_KEY: 'fake-key', EMAIL_FROM_ADDRESS: 'sender@example.test',
  EMAIL_STAGING_RECIPIENTS: 'first@example.test, QA@example.test',
};
const message = { to: 'qa@example.test', subject: 'Verify', text: 'private token' };
const local = () => assert.fail('Unexpected mailbox write');

test('default and local modes preserve the mailbox function', () => {
  assert.equal(createEmailSender(local, {}), local);
  assert.equal(createEmailSender(local, { EMAIL_PROVIDER: 'local' }), local);
});

test('misconfiguration fails before making a request', () => {
  for (const change of [
    { EMAIL_PROVIDER: 'typo' }, { APP_ENV: '' }, { APP_ENV: 'development' },
    { NODE_ENV: 'test' }, { NODE_ENV: 'development' }, { BREVO_API_KEY: '' },
    { EMAIL_FROM_ADDRESS: 'invalid' }, { EMAIL_STAGING_RECIPIENTS: '' },
    { EMAIL_STAGING_RECIPIENTS: '*' },
  ]) assert.throws(() => createEmailSender(local, { ...env, ...change }));
});

test('staging sends only approved addresses using the Brevo transactional API', async () => {
  const calls = [];
  const send = createEmailSender(local, env, async (...args) => {
    calls.push(args);
    return Response.json({ messageId: 'id' }, { status: 201 });
  });
  assert.equal((await send({ ...message, to: 'other@example.test' })).sent, false);
  await assert.rejects(send({ ...message, to: 'qa@example.test,other@example.test' }));
  await assert.rejects(send({ ...message, subject: 'a\nb' }));
  await assert.rejects(send({ ...message, text: '' }));
  assert.deepEqual(await send(message), { sent: true, messageId: 'id' });
  assert.equal(calls.length, 1);
  const [[url, options]] = calls;
  assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(options.headers['api-key'], env.BREVO_API_KEY);
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(options.body), {
    sender: { name: 'Orvexa', email: env.EMAIL_FROM_ADDRESS },
    to: [{ email: message.to }], subject: message.subject, textContent: message.text,
  });
});

test('production accepts a recipient outside the staging list', async () => {
  const send = createEmailSender(local, { ...env, APP_ENV: 'production' },
    async () => Response.json({ messageId: 'id' }, { status: 201 }));
  assert.equal((await send({ ...message, to: 'other@example.test' })).sent, true);
});

test('provider failures are sanitized and never retried', async t => {
  const log = t.mock.method(console, 'error', () => {});
  for (const status of [401, 429, 500, 201, null]) {
    const request = t.mock.fn(async () => {
      if (!status) throw new Error('private token');
      return new Response('private token', { status });
    });
    const send = createEmailSender(local, env, request);
    await assert.rejects(send(message), error =>
      error.message.startsWith('Brevo email delivery failed') && !error.message.includes('private'));
    assert.equal(request.mock.callCount(), 1);
  }
  assert.equal(log.mock.callCount(), 5);
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map(c => c.arguments)), /private|fake-key|example.test/);
});

const dev = { EMAIL_PROVIDER: 'mailpit', NODE_ENV: 'development', APP_ENV: 'development' };

test('Mailpit is restricted to local development', () => {
  for (const change of [{ RENDER: 'true' }, { APP_ENV: 'staging' }, { NODE_ENV: 'production' }]) {
    assert.throws(() => createEmailSender(local, { ...dev, ...change }), /local development/);
  }
});

test('Mailpit sends to the loopback inbox without Brevo credentials', async () => {
  const send = createEmailSender(local, dev, async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:8025/api/v1/send');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['api-key'], undefined);
    const body = JSON.parse(options.body);
    assert.equal(body.To[0].Email, message.to);
    assert.equal(body.Subject, message.subject);
    assert.equal(body.Text, message.text);
    return Response.json({ ID: 'test' });
  });
  assert.deepEqual(await send(message), { sent: true, messageId: 'test' });
  const failed = createEmailSender(local, dev, async () => new Response('', { status: 500 }));
  await assert.rejects(failed(message), /HTTP 500/);
});

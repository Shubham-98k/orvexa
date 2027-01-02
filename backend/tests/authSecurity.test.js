
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { query, closePool } from '../src/db/client.js';
import { io } from 'socket.io-client';

const origin = 'http://localhost:5173';
const secondOrigin = 'http://localhost:5174';
const db = process.env.TEST_DATABASE_URL ?? 'postgres://dev:dev@localhost:5432/orvexa_auth_staging_test';
const secret = randomBytes(32).toString('hex');

const env = {
  ...process.env,
  NODE_ENV: 'development',
  APP_ENV: 'development',
  EMAIL_PROVIDER: 'local',
  CLIENT_URL: `${origin},${secondOrigin}`,
  DATABASE_URL: db,
  JWT_SECRET: secret,
  PORT: '15987',
  PUBLIC_API_RATE_LIMIT_MAX_REQUESTS: '2',
  PUBLIC_SEARCH_RATE_LIMIT_MAX_REQUESTS: '2',
  PUBLIC_API_RATE_LIMIT_WINDOW_MS: '500',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
  GOOGLE_REDIRECT_URI: '',
};

Object.assign(process.env, env);

test('missing signing key prevents startup outside development', () => {
  const result = spawnSync(process.execPath, ['src/config/security.js'], {
    env: { ...env, NODE_ENV: 'production', JWT_SECRET: '' },
  });
  assert.equal(result.status, 1);
  assert.match(String(result.stderr), /JWT_SECRET/);
});

test('cookie sessions, sockets, recovery, limits and identity binding', { timeout: 30000 }, async t => {
  const mailboxDir = await mkdtemp(join(tmpdir(), 'orvexa-auth-mailbox-'));
  const mailboxPath = join(mailboxDir, 'test-emails.jsonl');

  // Each test run gets its own mailbox. Never touch the developer mailbox.
  env.EMAIL_TEST_MAILBOX_PATH = mailboxPath;

  const suffix = randomBytes(6).toString('hex');
  const email = suffix + '@example.test';
  const credentials = {
    emailOrUsername: email,
    password: randomUUID(),
  };

  let child;
  let logs = '';

  async function start() {
    child = spawn(process.execPath, ['index.js'], { env });
    child.stderr.on('data', data => { logs += data; });
    child.stdout.on('data', data => { logs += data; });

    await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw Error('Startup failed:\n' + logs);
      }),
    ]);
  }

  async function stop() {
    if (child?.exitCode === null && !child.signalCode) {
      child.kill();
      await once(child, 'exit');
    }
  }

  t.after(async () => {
    await stop();
    await query('DELETE FROM users WHERE email=$1', [email]);
    await closePool();
    await rm(mailboxDir, { recursive: true, force: true });
  });

  const base = 'http://localhost:15987';

  const call = (path, body, cookie = '', headers = {}) => fetch(base + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      'X-Orvexa': '1',
      Cookie: cookie,
      ...headers,
    },
  });

  async function readMailbox() {
    const content = await readFile(mailboxPath, 'utf8');
    return content
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line));
  }

  function findEmail(messages, subject) {
    const message = [...messages].reverse().find(item =>
      item.to === email && item.subject === subject
    );
    assert.ok(message, `Expected email: ${subject}`);
    return message;
  }

  function extractEmailLink(message, expectedPath) {
    const match = message.text.match(/https?:\/\/[^\s]+/);
    assert.ok(match, 'Expected a link in the email text');

    const url = new URL(match[0]);
    assert.equal(url.origin, origin, 'Email link must use the first configured frontend origin');
    assert.equal(url.pathname, expectedPath);
    assert.ok(url.searchParams.get('token'), 'Email link must contain a token');

    return url;
  }

  await start();

  assert.equal(
    (await call('auth/register', {}, '', { Origin: 'https://invalid.example' })).status,
    403
  );
  assert.equal(
    (await call('auth/register', {}, '', { 'X-Orvexa': '' })).status,
    403
  );

  const registration = await call('auth/register', {
    email,
    username: 'u' + suffix,
    displayName: 'Test',
    password: credentials.password,
  });

  assert.equal(registration.status, 201);
  const { user } = await registration.json();

  // Verify the actual registration email link, not a token read from the database.
  const registrationMailbox = await readMailbox();
  const verificationMessage = findEmail(
    registrationMailbox,
    'Verify your Orvexa email address'
  );
  const verificationUrl = extractEmailLink(verificationMessage, '/verify-email');
  const verificationToken = verificationUrl.searchParams.get('token');

  const verification = await call('auth/verify-email', {
    token: verificationToken,
  });
  assert.equal(verification.status, 200);

  const verifiedUser = await query(
    'SELECT email_verified_at, email_verification_token FROM users WHERE id=$1',
    [user.id]
  );
  assert.ok(verifiedUser.rows[0].email_verified_at);
  assert.equal(verifiedUser.rows[0].email_verification_token, null);

  const reusedToken = await call('auth/verify-email', {
    token: verificationToken,
  });
  assert.equal(reusedToken.status, 400);

  const missingToken = await call('auth/verify-email', {});
  assert.equal(missingToken.status, 400);

  async function login() {
    const res = await call('auth/login', credentials);
    assert.equal(res.status, 200);
    assert.ok(!('token' in await res.json()));

    const cookie = res.headers.get('set-cookie');
    assert.ok(cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax'));
    return cookie.split(';')[0];
  }

  const a = await login();
  const b = await login();
  assert.ok(a !== b);

  const me = async cookie => (await call('auth/me', null, cookie)).status;
  assert.equal(await me(a), 200);
  assert.equal(await me(b), 200);

  const socket = io(base, {
    extraHeaders: { Origin: origin, Cookie: a },
    reconnection: false,
    transports: ['websocket'],
  });
  t.after(() => socket.close());

  await Promise.race([
    once(socket, 'connect'),
    once(socket, 'connect_error').then(() => {
      throw Error('Socket failed');
    }),
  ]);

  const disconnected = once(socket, 'disconnect');
  assert.equal((await call('auth/logout', {}, a)).status, 200);
  await disconnected;

  assert.equal(await me(a), 401);
  assert.equal(await me(b), 200);

  await stop();
  env.AUTH_RATE_LIMIT_MAX_REQUESTS = '2';
  await start();

  assert.equal(await me(a), 401);
  assert.equal(await me(b), 200);
  assert.equal(await me(await login()), 200);
  assert.equal((await call('auth/login', {})).status, 400);

  const limited = await call(
    'auth/register',
    {},
    '',
    { 'X-Guest-Preview-Token': 'changed' }
  );
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);

  await stop();
  await start();

  const recovery = async address => {
    const response = await call('auth/forgot-password', { email: address });
    return {
      status: response.status,
      body: await response.json(),
    };
  };

  const knownRecovery = await recovery(email);
  const unknownRecovery = await recovery('missing@example.test');

  assert.deepEqual(
    knownRecovery,
    unknownRecovery,
    'Known and unknown accounts must receive identical recovery responses'
  );

  const recoveryMailbox = await readMailbox();
  const resetMessage = findEmail(
    recoveryMailbox,
    'Reset your Orvexa password'
  );
  const resetUrl = extractEmailLink(resetMessage, '/reset-password');
  const firstResetToken = resetUrl.searchParams.get('token');

  assert.equal(
    recoveryMailbox.some(message => message.to === 'missing@example.test'),
    false,
    'Unknown accounts must not generate emails'
  );

  // Simulate local email delivery failure using only the isolated test mailbox.
  await stop();
  await rm(mailboxPath, { force: true });
  await import('node:fs/promises').then(({ mkdir }) => mkdir(mailboxPath));
  await start();

  try {
    const failedDeliveryResponse = await recovery(email);
    const unknownAfterFailure = await recovery('missing@example.test');

    assert.deepEqual(
      failedDeliveryResponse,
      unknownAfterFailure,
      'Email delivery failure must not change the generic public response'
    );
  } finally {
    await rm(mailboxPath, { recursive: true, force: true });
  }

  assert.equal((await call('auth/reset-password', {})).status, 429);

  for (const path of ['public/discover', 'search?q=test']) {
    for (let i = 0; i < 2; i++) {
      assert.equal((await call(path)).status, 200);
    }

    const limit = await call(path);
    assert.equal(limit.status, 429);
    assert.ok(Number(limit.headers.get('retry-after')) > 0);
  }

  await wait(510);
  assert.equal((await call('public/discover')).status, 200);

  const { googleAccount } = await import('../src/controllers/google.js');
  const claims = {
    email,
    sub: randomUUID(),
    email_verified: true,
  };

  assert.ok(!await googleAccount(claims));
  assert.ok(!await googleAccount({ ...claims, email_verified: false }, { user }));
  assert.equal((await googleAccount(claims, { user })).id, user.id);
  assert.equal((await googleAccount(claims)).id, user.id);

  const sessions = await query(
    'SELECT id FROM auth_sessions WHERE user_id=$1',
    [user.id]
  );

  await query(
    'UPDATE auth_sessions SET expires_at=now() WHERE user_id=$1',
    [user.id]
  );

  assert.equal(await me(b), 401);

  // Request a fresh reset email after the simulated delivery failure.
  env.AUTH_RATE_LIMIT_MAX_REQUESTS = '10';
  await stop();
  await start();

  const freshRecovery = await recovery(email);
  assert.equal(freshRecovery.status, 200);

  const finalMailbox = await readMailbox();
  const finalResetMessage = findEmail(
    finalMailbox,
    'Reset your Orvexa password'
  );
  const finalResetUrl = extractEmailLink(finalResetMessage, '/reset-password');
  const expiredResetToken = finalResetUrl.searchParams.get('token');

  // An invalid reset token must be rejected.
  const invalidReset = await call('auth/reset-password', {
    token: randomUUID(),
    newPassword: randomUUID(),
  });
  assert.equal(invalidReset.status, 400);

  // Expire the real reset token in the test database.
  await query(
    `UPDATE users
     SET reset_password_expires = NOW() - INTERVAL '1 minute'
     WHERE lower(email) = $1`,
    [email]
  );

  // An expired reset token must be rejected.
  const expiredReset = await call('auth/reset-password', {
    token: expiredResetToken,
    newPassword: randomUUID(),
  });
  assert.equal(expiredReset.status, 400);

  // Request a fresh link for the successful-reset test.
  const renewedRecovery = await recovery(email);
  assert.equal(renewedRecovery.status, 200);

  const renewedMailbox = await readMailbox();
  const renewedMessage = findEmail(
    renewedMailbox,
    'Reset your Orvexa password'
  );
  const renewedUrl = extractEmailLink(renewedMessage, '/reset-password');
  const resetToken = renewedUrl.searchParams.get('token');

  // Restart to reset the authentication rate limit before consuming the link.
  await stop();
  await start();

  const fresh = await login();
  const newPassword = randomUUID();

  const reset = await call('auth/reset-password', {
    token: resetToken,
    newPassword,
  });
  assert.equal(reset.status, 200);

  // A consumed reset link must not work again.
  const reusedReset = await call('auth/reset-password', {
    token: resetToken,
    newPassword: randomUUID(),
  });
  assert.equal(reusedReset.status, 400);

  // Password reset must invalidate the previously active session.
  assert.equal(await me(fresh), 401);

  for (const value of [
    verificationToken,
    firstResetToken,
    expiredResetToken,
    resetToken,
    secret,
    a.split('=')[1],
    b.split('=')[1],
    ...sessions.rows.map(x => x.id),
  ]) {
    assert.ok(!logs.includes(value));
  }
});

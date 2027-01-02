import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { query, closePool } from '../src/db/client.js';
import { io } from 'socket.io-client';

const origin = 'http://localhost:5173';
const db = 'postgres://dev:dev@localhost:5432/orvexa_auth_staging_test';
const secret = randomBytes(32).toString('hex');
const env = { ...process.env, NODE_ENV:'development', APP_ENV:'development', CLIENT_URL:origin,
  DATABASE_URL:db, JWT_SECRET:secret, PORT:'15987', PUBLIC_API_RATE_LIMIT_MAX_REQUESTS:'2',
  PUBLIC_SEARCH_RATE_LIMIT_MAX_REQUESTS:'2', PUBLIC_API_RATE_LIMIT_WINDOW_MS:'500',
  GOOGLE_CLIENT_ID:'', GOOGLE_CLIENT_SECRET:'', GOOGLE_REDIRECT_URI:'' };
Object.assign(process.env,env);

test('missing signing key prevents startup outside development', () => {
  const result = spawnSync(process.execPath,['src/config/security.js'], {
    env:{...env, NODE_ENV:'production', JWT_SECRET:''}
  });
  assert.equal(result.status,1);
  assert.match(String(result.stderr),/JWT_SECRET/);
});

test('cookie sessions, sockets, recovery, limits and identity binding', {timeout:30000}, async t => {
  const suffix = randomBytes(6).toString('hex');
  const email = suffix + '@example.test';
  const credentials = {emailOrUsername:email,password:randomUUID()};
  let child, logs = '';
  async function start() {
    child = spawn(process.execPath,['index.js'],{env});
    child.stderr.on('data',data => { logs += data; });
    child.stdout.on('data',data => { logs += data; });
    await Promise.race([once(child.stdout,'data'),once(child,'exit').then(() => {throw Error('Startup failed');})]);
  }
  async function stop() {
    if (child?.exitCode === null && !child.signalCode) {
      child.kill();
      await once(child,'exit');
    }
  }
  t.after(async () => {
    await stop();
    await query('DELETE FROM users WHERE email=$1',[email]);
    await closePool();
  });
  const base = 'http://localhost:15987';
  const call = (path,body,cookie='',headers={}) => fetch(base+'/api/'+path,{
    method:body?'POST':'GET',body:body ? JSON.stringify(body) : undefined,
    headers:{Origin:origin,'Content-Type':'application/json','X-Orvexa':'1',Cookie:cookie,...headers}
  });
  await start();
  assert.equal((await call('auth/register',{},'',{Origin:'https://invalid.example'})).status,403);
  assert.equal((await call('auth/register',{},'',{'X-Orvexa':''})).status,403);
  const registration = await call('auth/register',{email,username:'u'+suffix,displayName:'Test',password:credentials.password});
  assert.equal(registration.status,201);
  const {user} = await registration.json();
  async function login() {
    const res = await call('auth/login',credentials);
    assert.equal(res.status,200);
    assert.ok(!('token' in await res.json()));
    const cookie = res.headers.get('set-cookie');
    assert.ok(cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax'));
    return cookie.split(';')[0];
  }
  const a = await login(), b = await login();
  assert.ok(a !== b);
  const me = async cookie => (await call('auth/me',null,cookie)).status;
  assert.equal(await me(a),200);
  assert.equal(await me(b),200);
  const socket = io(base,{extraHeaders:{Origin:origin,Cookie:a},reconnection:false,transports:['websocket']});
  t.after(() => socket.close());
  await Promise.race([once(socket,'connect'),once(socket,'connect_error').then(()=>{throw Error('Socket failed');})]);
  const disconnected = once(socket,'disconnect');
  assert.equal((await call('auth/logout',{},a)).status,200);
  await disconnected;
  assert.equal(await me(a),401);
  assert.equal(await me(b),200);
  await stop();
  env.AUTH_RATE_LIMIT_MAX_REQUESTS='2';
  await start();
  assert.equal(await me(a),401);
  assert.equal(await me(b),200);
  assert.equal(await me(await login()),200);
  assert.equal((await call('auth/login',{})).status,400);
  const limited = await call('auth/register',{},'',{'X-Guest-Preview-Token':'changed'});
  assert.equal(limited.status,429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  await stop();
  await start();
  const recovery = async email => (await call('auth/forgot-password',{email})).json();
  assert.deepEqual(await recovery(email),await recovery('missing@example.test'));
  assert.equal((await call('auth/reset-password',{})).status,429);
  for (const path of ['public/discover','search?q=test']) {
    for (let i=0;i<2;i++) assert.equal((await call(path)).status,200);
    const limit = await call(path);
    assert.equal(limit.status,429);
    assert.ok(Number(limit.headers.get('retry-after'))>0);
  }
  await wait(510);
  assert.equal((await call('public/discover')).status,200);
  const {googleAccount} = await import('../src/controllers/google.js');
  const claims = {email,sub:randomUUID(),email_verified:true};
  assert.ok(!await googleAccount(claims));
  assert.ok(!await googleAccount({...claims,email_verified:false},{user}));
  assert.equal((await googleAccount(claims,{user})).id,user.id);
  assert.equal((await googleAccount(claims)).id,user.id);
  const sessions = await query('SELECT id FROM auth_sessions WHERE user_id=$1',[user.id]);
  await query("UPDATE auth_sessions SET expires_at=now() WHERE user_id=$1",[user.id]);
  assert.equal(await me(b),401);
  await stop();
  await start();
  const fresh = await login();
  const reset = randomUUID();
  await query("UPDATE users SET reset_password_token=$1, reset_password_expires=now()+interval '1 hour' WHERE id=$2",
    [createHash('sha256').update(reset).digest('hex'),user.id]);
  assert.equal((await call('auth/reset-password',{token:reset,newPassword:randomUUID()})).status,200);
  assert.equal(await me(fresh),401);
  for (const value of [reset,secret,a.split('=')[1],b.split('=')[1],...sessions.rows.map(x=>x.id)]) {
    assert.ok(!logs.includes(value));
  }
});

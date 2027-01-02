import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

test('saved user content remains text with and without the built CSP', {timeout:60000}, async t => {
  const origin = 'http://127.0.0.1:15173';
  Object.assign(process.env, {
    NODE_ENV:'development', APP_ENV:'development', CLIENT_URL:origin,
    DATABASE_URL:'postgres://dev:dev@localhost:5432/orvexa_auth_staging_test',
    JWT_SECRET:randomUUID(), GOOGLE_CLIENT_ID:'', GOOGLE_CLIENT_SECRET:'',
  });
  const {default:app} = await import('../../backend/src/app.js');
  const {query,closePool} = await import('../../backend/src/db/client.js');
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const api = 'http://127.0.0.1:' + server.address().port + '/api';
  process.env.VITE_API_URL = api;
  const dir = await mkdtemp(join(tmpdir(),'orvexa-ui-'));
  const username = 'ui_' + randomUUID().slice(0,8);
  let browser, ui, userId;
  t.after(async () => {
    await browser?.close();
    await ui?.close();
    server.close();
    try {
      if (userId) await query('DELETE FROM users WHERE id=$1 AND username=$2',[userId,username]);
    } finally {
      await closePool();
      await rm(dir,{recursive:true,force:true});
    }
  });
  process.env.NODE_ENV = 'production';
  const config = {build:{outDir:dir,emptyOutDir:true},logLevel:'error'};
  await build(config);
  const headers = await readFile(join(dir,'_headers'),'utf8');
  assert.ok(headers.includes("frame-ancestors 'none'") && headers.includes(new URL(api).origin));
  ui = await preview({...config,preview:{host:'127.0.0.1',port:15173,strictPort:true}});
  browser = await chromium.launch({channel:'chrome'});
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const marker = '<b data-probe>plain</b>';
  const text = '<span data-probe onclick="window.probeRan=true">text</span>';
  async function save(path,body) {
    const response = await page.request.post(api+path,{data:body,headers:{Origin:origin,'X-Orvexa':'1'}});
    assert.ok(response.ok(),path+' returned '+response.status());
    return response.json();
  }
  const {user} = await save('/auth/register',{username,email:username+'@example.test',displayName:marker,password:randomUUID()});
  userId = user.id;
  const {post} = await save('/posts',{body:'Post '+text});
  await save('/posts/'+post.id+'/replies',{body:'Comment '+text});
  const {article} = await save('/knowledge',{title:'Test article',summary:'Test',body:[{type:'paragraph',content:'Block '+text}]});
  const storageState = await page.context().storageState();
  for (const bypassCSP of [false,true]) {
    const reader = await browser.newPage({storageState,bypassCSP});
    reader.setDefaultTimeout(5000);
    for (const [route,values] of [
      ['/profile/'+username,[marker]],
      ['/posts/'+post.id,['Post '+text,'Comment '+text]],
      ['/knowledge/'+article.id,['Block '+text]],
    ]) {
      await reader.goto(origin+route);
      for (const value of values) await reader.getByText(value).first().waitFor();
      await reader.reload();
      for (const value of values) await reader.getByText(value).first().waitFor();
      assert.equal(await reader.locator('[data-probe]').count(),0);
    }
    const ran = await reader.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'window.probeRan=true';
      document.head.append(script);
      return Boolean(window.probeRan);
    });
    assert.equal(ran,bypassCSP);
    await reader.close();
  }
  await page.route('**/api/auth/google/status',route=>route.fulfill({json:{enabled:true}}));
  await page.goto(origin+'/login');
  for (const url of ['javascript:void(0)','https://accounts.google.com.invalid/o/oauth2/v2/auth','https://accounts.google.com/other']) {
    await page.route('**/api/auth/google/start',route=>route.fulfill({json:{url}}),{times:1});
    await page.getByRole('button',{name:'Continue with Google'}).click();
    await page.getByText('Google sign-in is unavailable.',{exact:false}).waitFor();
    assert.equal(page.url(),origin+'/login');
  }
});

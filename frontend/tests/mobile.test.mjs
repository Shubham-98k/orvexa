import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('mobile navigation, search, editor and inbox remain usable across breakpoints', async (t) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  t.after(() => server.close());
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ hasTouch: true, isMobile: true });
  page.setDefaultTimeout(5000);
  const user = { id: '1', username: 'alex', displayName: 'Alex', initials: 'AJ' };
  const other = { id: '2', displayName: 'A long conversation participant name' };
  let reads = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.href.startsWith(origin)) return route.continue();
    if (!url.pathname.startsWith('/api/')) return route.abort();
    if (url.pathname.endsWith('/read')) reads++;
    return route.fulfill({ json: {
      user, notifications: [], items: [], messages: [],
      conversations: [{ id: 'chat', participants: [user, other] }],
    } });
  });

  const button = name => page.getByRole('button', { name, exact: true });
  const nav = page.getByRole('navigation', { name: 'Quick navigation' });
  const drawer = page.getByRole('dialog', { name: 'Navigation' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(origin + 'app');
  await nav.getByText('Chats').tap();
  const chat = page.getByText(other.displayName, { exact: true });
  await chat.waitFor();
  assert.equal(reads, 0);
  await chat.tap();
  const input = page.getByPlaceholder('Message ' + other.displayName + '...');
  await input.fill('Draft');
  for (const height of [568, 340]) {
    await page.setViewportSize({ width: 320, height });
    const send = await button('Send message').boundingBox();
    const bar = await nav.boundingBox();
    assert.ok(send.y >= bar.y + bar.height);
    assert.ok(send.y + send.height <= height);
    assert.ok(send.x + send.width <= 320);
  }
  await button('Back to conversations').tap();
  await chat.tap();
  assert.equal(await input.inputValue(), 'Draft');
  await page.setViewportSize({ width: 320, height: 568 });
  const search = page.getByRole('searchbox', { name: 'Search Orvexa' });
  await button('Search').tap();
  await search.fill('hello');
  await search.press('Enter');
  await page.waitForURL(origin + 'app');
  await button('Clear search').tap();
  await button('Search').tap();
  await page.getByTitle('Filter scope: All').tap();
  await page.getByRole('search').getByText('Discussions').tap();
  await button('Create new item').tap();
  const modal = page.locator('.create-modal-backdrop > div');
  await modal.waitFor();
  assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
  await button('Close editor').tap();
  await button('Open navigation').tap();
  await button('Switch to dark mode').tap();
  await button('Switch to light mode').waitFor();
  await button('Close navigation').tap();

  await button('Open navigation').tap();
  await drawer.getByText('My Library').tap();
  await button('Collections').tap();
  await button('Create Collection').tap();
  await page.getByRole('dialog', { name: 'Create collection' }).waitFor();
  await button('Cancel').tap();

  for (const width of [320, 375, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 700 });
    await button('Open navigation').tap();
    await drawer.getByText('My Library').waitFor();
    await button('Close navigation').tap();
    const create = await button('Create new item').boundingBox();
    assert.ok(Math.abs(create.x + create.width / 2 - width / 2) < 1);
    assert.ok(create.y < 100);
    assert.ok(await button('Search').isVisible());
    for (const name of ['Feed', 'People', 'Circles', 'Chats', 'Library', 'Studio']) {
      const link = nav.getByRole('link', { name });
      const box = await link.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width);
      assert.ok(box.width >= 44 && box.height >= 44);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await button('Open navigation').tap();
  for (const width of [901, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await drawer.waitFor({ state: 'hidden' });
    assert.equal(await nav.isVisible(), false);
    assert.ok(await page.getByLabel('Sidebar Navigation').isVisible());
    assert.ok(await button('Create new item').isVisible());
  }
});

import { exchanges } from '../src/seeds/conversations.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertLocalEnvironment } from '../src/seeds/seedSql.js';
import { people } from '../src/seeds/people.js';
import { circles, fieldNotes } from '../src/seeds/circles.js';
import { photo } from '../src/seeds/photos.js';

const url = 'postgres://dev:dev@localhost:5432/orvexa_dev?sslmode=disable';
const local = { NODE_ENV: 'development', APP_ENV: 'development', DATABASE_URL: url, DIRECT_URL: url };

test('local seed rejects shared environments and redirected or unexpected connection strings', () => {
  assert.doesNotThrow(() => assertLocalEnvironment(local));
  for (const variable of ['DATABASE_URL', 'DIRECT_URL']) {
    for (const invalid of [undefined, url.replace('localhost', 'db.example.org'), url.replace('localhost', 'localhost.example.org'),
      url.replace('5432', '5433'), url.replace('orvexa_dev', 'staging'), url + '&host=example.org', url + '#fragment']) {
      assert.throws(() => assertLocalEnvironment({ ...local, [variable]: invalid }), /refused/);
    }
  }
  for (const env of [{ RENDER: 'true' }, { APP_ENV: 'staging' }, { NODE_ENV: 'production' }, { APP_ENV: undefined }]) {
    assert.throws(() => assertLocalEnvironment({ ...local, ...env }), /refused/);
  }
});

test('local community has unique profiles, real photo keys and distinct conversations', () => {
  assert.equal(new Set(people.map(p => p.key)).size, people.length);
  assert.equal(new Set(people.map(p => p.portrait)).size, people.length);
  const titles = new Set();
  for (const circle of circles) {
    const [key, minutes, picture, title] = fieldNotes[circle.slug];
    assert.ok(people.find(person => person.key === key)?.joinedDays * 1440 > minutes);
    assert.ok(photo(picture));
    assert.ok(!titles.has(title));
    titles.add(title);
    assert.ok(photo(circle.cover));
    for (const item of [...circle.posts, ...circle.talks, ...circle.articles]) {
      if (item.image) assert.ok(photo(item.image));
      assert.ok(!titles.has(item.title), item.title);
      assert.ok(item.comments.length && !item.comments[0].startsWith('> '));
      titles.add(item.title);
    }
  }
});

test('every open seed thread has a multi-person conversation', () => {
  for (const circle of circles) {
    const threads = exchanges[circle.slug];
    assert.equal(threads.length, circle.posts.length + circle.talks.length + circle.articles.length);
    for (const line of threads) {
      const turns = line.split('|');
      assert.ok(turns.length >= 2 && turns.length <= 6 && turns.every(turn => turn.trim()));
    }
  }
});

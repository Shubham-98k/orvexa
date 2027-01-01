import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after, before } from 'node:test';
import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

let vite;
let KnowledgeReaderChatWidget;
let widgetSource;
let layoutSource;
const originalLocalStorage = globalThis.localStorage;

before(async () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
  vite = await createServer({
    configFile: 'vite.config.js',
    server: { middlewareMode: true },
    appType: 'custom',
  });
  ({ default: KnowledgeReaderChatWidget } = await vite.ssrLoadModule(
    '/src/components/knowledge/KnowledgeReaderChatWidget.jsx'
  ));
  [widgetSource, layoutSource] = await Promise.all([
    readFile(new URL('../src/components/knowledge/KnowledgeReaderChatWidget.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/layout/AppLayout.jsx', import.meta.url), 'utf8'),
  ]);
});

after(async () => {
  await vite?.close();
  if (originalLocalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = originalLocalStorage;
});

const renderWidget = (user) => {
  const store = configureStore({
    reducer: (state = { auth: { user } }) => state,
  });
  return renderToStaticMarkup(
    React.createElement(
      Provider,
      { store },
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(KnowledgeReaderChatWidget)
      )
    )
  );
};

test('unauthenticated members do not see the chat launcher', () => {
  assert.equal(renderWidget(null), '');
});

test('authenticated members see the accessible floating launcher', () => {
  const markup = renderWidget({ id: 'member-1' });

  assert.match(markup, /aria-label="Open AI Reader chat"/);
  assert.match(markup, /aria-expanded="false"/);
});

test('AppLayout mounts a distinct in-memory widget for the signed-in account', () => {
  assert.match(layoutSource, /\{user\?\.id && <KnowledgeReaderChatWidget key=\{user\.id\} \/>\}/);
});

test('widget source retains the requested interaction and accessibility safeguards', () => {
  assert.match(widgetSource, /event\.key === 'Escape'/);
  assert.match(widgetSource, /launcherRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(widgetSource, /requestInFlightRef\.current/);
  assert.match(widgetSource, /failedQuestion &&/);
  assert.match(widgetSource, />\s*Retry\s*</);
  assert.match(widgetSource, /role="status"/);
  assert.match(widgetSource, /role="log"/);
  assert.match(widgetSource, /calc\(100dvh-1rem\)/);
});

test('answers are rendered without HTML injection and citations use validated backend links', () => {
  assert.match(widgetSource, /renderMarkdown\(message\.content\)/);
  assert.doesNotMatch(widgetSource, /dangerouslySetInnerHTML/);
  assert.ok(widgetSource.includes("source.url.startsWith('/knowledge/')"));
  assert.match(widgetSource, /to=\{source\.url\}/);
  assert.match(widgetSource, /source\.title/);
});

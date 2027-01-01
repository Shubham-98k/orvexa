import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

let dom;
let vite;
let KnowledgeReaderChatWidget;
let testing;
let requests;
let currentPath;
const originalFetch = globalThis.fetch;
const originalGlobals = new Map([
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'Node',
  'MutationObserver',
  'localStorage',
  'IS_REACT_ACT_ENVIRONMENT',
].map((key) => [key, globalThis[key]]));

before(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: dom.window.navigator,
  });
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Node = dom.window.Node;
  globalThis.MutationObserver = dom.window.MutationObserver;
  globalThis.localStorage = dom.window.localStorage;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  testing = await import('@testing-library/react');
  vite = await createServer({
    configFile: 'vite.config.js',
    server: { middlewareMode: true },
    appType: 'custom',
  });
  ({ default: KnowledgeReaderChatWidget } = await vite.ssrLoadModule(
    '/src/components/knowledge/KnowledgeReaderChatWidget.jsx'
  ));
});

beforeEach(() => {
  requests = [];
  localStorage.setItem('orvexa_token', 'test-auth-token');
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return jsonResponse({
      status: 'answered',
      answer: 'A grounded answer.',
      sources: [],
    });
  };
});

afterEach(() => {
  testing.cleanup();
  localStorage.clear();
  globalThis.fetch = originalFetch;
});

after(async () => {
  await vite?.close();
  dom?.window.close();
  for (const [key, value] of originalGlobals) {
    if (value === undefined) delete globalThis[key];
    else Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
});

const jsonResponse = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  json: async () => data,
});

const LocationProbe = () => {
  currentPath = useLocation().pathname;
  return null;
};

const renderWidget = (user, initialPath = '/') => {
  const store = configureStore({
    reducer: (state = { auth: { user } }) => state,
  });
  return testing.render(
    React.createElement(
      Provider,
      { store },
      React.createElement(
        MemoryRouter,
        { initialEntries: [initialPath] },
        React.createElement(LocationProbe),
        React.createElement(KnowledgeReaderChatWidget)
      )
    )
  );
};

const openPanel = () => {
  testing.fireEvent.click(testing.screen.getByRole('button', { name: 'Open AI Reader chat' }));
  return testing.screen.getByRole('dialog', { name: 'AI Reader' });
};

const askQuestion = (question) => {
  const input = testing.screen.getByRole('textbox', { name: 'Ask AI Reader' });
  testing.fireEvent.change(input, { target: { value: question } });
  testing.fireEvent.click(testing.screen.getByRole('button', { name: 'Send' }));
};

test('only signed-in members see the floating launcher', () => {
  const signedOut = renderWidget(null);
  assert.equal(testing.screen.queryByRole('button', { name: 'Open AI Reader chat' }), null);
  signedOut.unmount();

  renderWidget({ id: 'member-1' });
  assert.ok(testing.screen.getByRole('button', { name: 'Open AI Reader chat' }));
});

test('opening and closing keeps the route and page scroll unchanged and restores focus', () => {
  renderWidget({ id: 'member-1' }, '/knowledge/current-article');
  const launcher = testing.screen.getByRole('button', { name: 'Open AI Reader chat' });
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 42 });
  let scrollToCalls = 0;
  window.scrollTo = () => { scrollToCalls += 1; };

  openPanel();
  assert.equal(currentPath, '/knowledge/current-article');
  assert.equal(window.scrollY, 42);
  assert.equal(document.activeElement, testing.screen.getByRole('textbox', { name: 'Ask AI Reader' }));

  testing.fireEvent.keyDown(window, { key: 'Escape' });
  assert.equal(testing.screen.queryByRole('dialog', { name: 'AI Reader' }), null);
  assert.equal(document.activeElement, launcher);
  assert.equal(currentPath, '/knowledge/current-article');
  assert.equal(window.scrollY, 42);
  assert.equal(scrollToCalls, 0);
});

test('closing and reopening preserves the conversation, while New Chat clears it', async () => {
  renderWidget({ id: 'member-1' });
  openPanel();
  askQuestion('How do I build a reading habit?');
  await testing.screen.findByText('A grounded answer.');

  testing.fireEvent.click(testing.screen.getByRole('button', { name: 'Close AI Reader' }));
  openPanel();
  assert.ok(testing.screen.getByText('How do I build a reading habit?'));
  assert.ok(testing.screen.getByText('A grounded answer.'));

  testing.fireEvent.click(testing.screen.getByRole('button', { name: 'New Chat' }));
  assert.equal(testing.screen.queryByText('A grounded answer.'), null);
  assert.ok(testing.screen.getByText('Hi! Ask me a question based on public Knowledge articles.'));
});

test('shows the submitted question and loading state, and sends only once while pending', async () => {
  let finishRequest;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return new Promise((resolve) => { finishRequest = resolve; });
  };

  renderWidget({ id: 'member-1' });
  openPanel();
  askQuestion('Please summarize this article.');

  assert.ok(testing.screen.getByText('Please summarize this article.'));
  assert.ok(testing.screen.getByRole('status', { name: '' }));
  assert.equal(testing.screen.getByRole('button', { name: 'Searching…' }).disabled, true);
  assert.equal(requests.length, 1);

  finishRequest(jsonResponse({
    status: 'answered',
    answer: 'Summary ready.',
    sources: [],
  }));
  await testing.screen.findByText('Summary ready.');
  assert.equal(requests.length, 1);
});

test('keeps a failed question available and Retry resends it', async () => {
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    if (requests.length === 1) {
      return jsonResponse({ error: 'Gemini is temporarily unavailable.' }, 503);
    }
    return jsonResponse({
      status: 'answered',
      answer: 'The retry worked.',
      sources: [],
    });
  };

  renderWidget({ id: 'member-1' });
  openPanel();
  askQuestion('How can I retry this?');

  await testing.screen.findByRole('alert');
  assert.equal(testing.screen.getByRole('textbox', { name: 'Ask AI Reader' }).value, 'How can I retry this?');
  testing.fireEvent.click(testing.screen.getByRole('button', { name: 'Retry' }));

  await testing.screen.findByText('The retry worked.');
  assert.equal(requests.length, 2);
  assert.equal(JSON.parse(requests[0].options.body).question, 'How can I retry this?');
  assert.equal(JSON.parse(requests[1].options.body).question, 'How can I retry this?');
});

test('renders Markdown safely and displays only backend-provided source links', async () => {
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return jsonResponse({
      status: 'answered',
      answer: '<img src=x onerror=alert(1)>\n\n**Important**\n\n- First point\n- Second point',
      sources: [{
        articleId: 'article-1',
        title: 'Trusted public article',
        authorName: 'Orvexa author',
        url: '/knowledge/article-1',
      }],
    });
  };

  const { container } = renderWidget({ id: 'member-1' });
  openPanel();
  askQuestion('What should I know?');

  const source = await testing.screen.findByRole('link', { name: /Trusted public article/ });
  assert.equal(source.getAttribute('href'), '/knowledge/article-1');
  assert.equal(currentPath, '/');
  assert.equal(container.querySelector('img'), null);
  assert.equal(container.querySelector('strong')?.textContent, 'Important');
  assert.deepEqual(
    [...container.querySelectorAll('ul li')].map((item) => item.textContent),
    ['First point', 'Second point']
  );
  assert.ok(testing.screen.getByText('<img src=x onerror=alert(1)>'));

  testing.fireEvent.click(source);
  assert.equal(currentPath, '/knowledge/article-1');
});

test('shows the backend insufficient-information answer without inventing sources', async () => {
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return jsonResponse({
      status: 'no_sources',
      answer: "I couldn't find enough information in public Knowledge articles.",
      sources: [],
    });
  };

  renderWidget({ id: 'member-1' });
  openPanel();
  askQuestion('What does an unavailable article say?');

  assert.ok(await testing.screen.findByText(
    "I couldn't find enough information in public Knowledge articles."
  ));
  assert.equal(testing.screen.queryByRole('link'), null);
});

test('resizes around the mobile keyboard while keeping Close, input, and Send visible', () => {
  const originalViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const originalWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
  const originalHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  const visualViewport = new window.EventTarget();
  visualViewport.height = 700;
  visualViewport.offsetTop = 0;
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: visualViewport });
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

  try {
    const { container } = renderWidget({ id: 'member-1' });
    openPanel();
    const panel = container.querySelector('#knowledge-reader-panel');
    const form = testing.screen.getByRole('textbox', { name: 'Ask AI Reader' }).closest('form');

    assert.match(panel.className, /left-2 right-2/);
    assert.equal(panel.style.height, '672px');
    assert.equal(panel.style.bottom, '108px');
    assert.ok(form.className.includes('shrink-0'));
    assert.ok(testing.screen.getByRole('button', { name: 'Close AI Reader' }));
    assert.ok(testing.screen.getByRole('button', { name: 'Send' }));

    visualViewport.height = 300;
    testing.act(() => visualViewport.dispatchEvent(new window.Event('resize')));

    assert.equal(panel.style.height, '284px');
    assert.equal(panel.style.bottom, '508px');
    assert.ok(testing.screen.getByRole('textbox', { name: 'Ask AI Reader' }));
    assert.ok(testing.screen.getByRole('button', { name: 'Send' }));
  } finally {
    if (originalViewport) Object.defineProperty(window, 'visualViewport', originalViewport);
    else delete window.visualViewport;
    if (originalWidth) Object.defineProperty(window, 'innerWidth', originalWidth);
    if (originalHeight) Object.defineProperty(window, 'innerHeight', originalHeight);
  }
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { json } from 'node:stream/consumers';
import test, { after, before } from 'node:test';
import { registerAuxPane } from '../sidecars/chat_images/lib/aux-pane.mjs';
import { createCdpInjector } from '../sidecars/chat_images/lib/cdp.mjs';
import { startLocalApiServer } from '../sidecars/chat_images/main.mjs';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}
const executablePath = [process.env.CHROMIUM_PATH, chromium?.executablePath(), '/usr/bin/chromium']
  .find(path => path && existsSync(path));
const skip = !chromium ? 'Playwright not installed' : !executablePath && 'Chromium not installed';
let browser;
before(async () => {
  if (!skip) browser = await chromium.launch({ executablePath });
});
after(() => browser?.close());

const hostCid = 'host-conversation';
const recentCid = 'recent-conversation';
const token = 'private-test-token';
const policy = "default-src 'self'";

class SdkResponse {
  constructor(body, { status = 200, contentType = 'application/json', headers = {} } = {}) {
    Object.assign(this, { body, status, contentType, headers });
  }
}

// Use separate loopback ports. A direct fetch from the webview to the private
// API would fail the browser's CSP even though both services run on localhost.
async function serve(t, handle) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const data = req.method === 'POST' ? await json(req) : Object.fromEntries(url.searchParams);
      const out = await handle(url.pathname, data, req, url);
      const { body, status, contentType, headers } = out instanceof SdkResponse ? out : new SdkResponse(out);
      res.writeHead(status, { 'Content-Type': contentType, ...headers });
      res.end(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body));
    } catch (error) {
      res.writeHead(500).end(error.message);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return 'http://127.0.0.1:' + server.address().port;
}

async function fixture(t, mock = {}) {
  const apiBase = mock.apiBase || await serve(t, async (path, data, req, url) => {
    if (url.searchParams.get('token') !== token) return new SdkResponse('unauthorized', { status: 401 });
    if (path === '/api/conversations') {
      if (mock.failConversations) return new SdkResponse({ ok: false, error: 'unavailable' }, { status: 503 });
      return { ok: true, conversations: [{ cid: recentCid, title: 'Recent', count: 2, latestMtime: 1710000000000 }] };
    }
    if (path === '/api/resources') {
      if (mock.unauthorizedOnce) {
        mock.unauthorizedOnce = false;
        return new SdkResponse({ ok: false, error: 'Unauthorized' }, { status: 401 });
      }
      if (mock.fail) return new SdkResponse({ ok: false, error: 'unavailable' }, { status: 503 });
      if (data.cid === mock.delayedCid) await mock.gate;
      const items = ['report', 'summary'].map(label => ({
        id: data.cid + '-' + label, name: label + '.csv', kind: 'doc', ext: 'CSV', source: 'ref',
        displayPath: '/work/' + data.cid + '/' + label + '.csv', previewable: true, size: 1234, mtimeMs: 1710000000000
      }));
      return { ok: true, cid: data.cid, items };
    }
    if (path === '/api/preview') return { ok: true, text: 'Preview ' + data.id };
    if (path === '/api/jump' && req.method === 'POST') {
      mock.jump = data;
      return { ok: true };
    }
    return new SdkResponse('not found', { status: 404 });
  });
  const routes = new Map();
  const app = {
    page(path, fn) { routes.set('GET ' + path, fn); },
    api(path, fn, method = 'GET') { routes.set(method.toUpperCase() + ' ' + path, fn); }
  };
  registerAuxPane(app, { Response: SdkResponse, apiBase, token, version: 'test' });
  const origin = await serve(t, async (path, data, req) => {
    if (path === '/preload.js') return new SdkResponse(`
      window.sidecar = {
        async fetch(url, options) {
          const response = await window.fetch(url, options);
          return ${Boolean(mock.jsonFetch)} ? response.json() : response;
        },
        conversationId: ${JSON.stringify(mock.hostCid ?? hostCid)},
        onConversationChange(cb) {
          window.activate = cid => { this.conversationId = cid; cb(cid); };
        }
      };`, { contentType: 'text/javascript' });
    const handler = routes.get(req.method + ' ' + path);
    if (!handler) return new SdkResponse('not found', { status: 404 });
    const result = await handler(data, req);
    if (path !== '/') return result;
    mock.pageLoads = (mock.pageLoads || 0) + 1;
    const html = result instanceof SdkResponse ? result.body : result;
    return new SdkResponse(html, { contentType: 'text/html; charset=utf-8', headers: { 'Content-Security-Policy': policy } });
  });
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 360, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener('securitypolicyviolation', e => window.violations.push(e.violatedDirective));
  });
  t.after(async () => {
    const violations = await page.evaluate(() => window.violations);
    await page.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(violations, [], 'all pane resources must comply with the host CSP');
  });
  page.setDefaultTimeout(4000);
  await page.goto(origin);
  const pane = page.locator('.ptmod-ci-wall.ptmod-ci-pane');
  await pane.waitFor();
  const report = cid => pane.locator('.ptmod-ci-card[data-id="' + cid + '-report"]');
  return { page, pane, report, select: pane.locator('select#convSel') };
}

test('aux pane opens the host conversation even outside the recent list and supports file actions', { skip }, async t => {
  const mock = {};
  const { page, pane, select, report } = await fixture(t, mock);
  await report(hostCid).waitFor();
  assert.equal(await select.inputValue(), hostCid);
  assert.equal(await page.locator('#ptmod-ci-topbtn, .ptmod-ci-closebtn:visible').count(), 0);
  await select.selectOption(recentCid);
  await report(recentCid).waitFor();
  await pane.locator('.ptmod-ci-search').fill('report');
  await pane.locator('.ptmod-ci-view[data-view="list"]').click();
  assert.equal(await pane.getAttribute('data-view'), 'list');
  assert.equal(await pane.locator('.ptmod-ci-card').count(), 1);
  assert.ok(await pane.evaluate(el => el.scrollWidth <= el.clientWidth));
  await report(recentCid).locator('.ptmod-ci-open').click();
  await page.getByText('Preview ' + recentCid + '-report', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await report(recentCid).locator('.ptmod-ci-more').click();
  await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST'),
    pane.locator('.ptmod-ci-menu').getByText(/定位/).click()
  ]);
  assert.equal(mock.jump.cid, recentCid);
  assert.equal(mock.jump.item.id, recentCid + '-report');
});

test('aux pane surfaces a failed resources request and can retry without a reload', { skip }, async t => {
  const mock = { fail: true };
  const { pane, report } = await fixture(t, mock);
  const error = pane.locator('.ptmod-ci-error, .ptmod-ci-empty').filter({ hasText: /失败|错误|无法|重试|unavailable|503/i }).first();
  await error.waitFor();
  mock.fail = false;
  await pane.locator('.ptmod-ci-refbtn').click();
  await report(hostCid).waitFor();
  assert.equal(await error.isVisible(), false);
  assert.equal(mock.pageLoads, 1);
});

test('aux pane retries the recent list without a host conversation and accepts decoded SDK JSON', { skip }, async t => {
  const mock = { hostCid: '', failConversations: true, jsonFetch: true };
  const { pane, report, select } = await fixture(t, mock);
  const retry = pane.locator('.ptmod-ci-retry');
  await retry.waitFor();
  assert.equal(await pane.locator('.ptmod-ci-card').count(), 0);
  mock.failConversations = false;
  await retry.click();
  await report(recentCid).waitFor();
  assert.equal(await select.inputValue(), recentCid);
  assert.equal(await retry.isVisible(), false);
  assert.equal(mock.pageLoads, 1);
});

test('leaving a host conversation clears its files and preview while keeping manual selection', { skip }, async t => {
  const { page, pane, select, report } = await fixture(t);
  await report(hostCid).locator('.ptmod-ci-open').click();
  const preview = page.getByText('Preview ' + hostCid + '-report', { exact: true });
  await preview.waitFor();
  await page.evaluate(() => window.activate(''));
  await preview.waitFor({ state: 'hidden' });
  await report(hostCid).waitFor({ state: 'hidden' });
  assert.equal(await pane.locator('.ptmod-ci-card').count(), 0);
  assert.equal(await select.inputValue(), '');
  await select.selectOption(recentCid);
  await report(recentCid).waitFor();
});

test('aux pane reloads the document on retry after an expired session', { skip }, async t => {
  const mock = { unauthorizedOnce: true };
  const { page, pane, report } = await fixture(t, mock);
  await Promise.all([
    page.waitForEvent('framenavigated', frame => frame === page.mainFrame()),
    pane.locator('.ptmod-ci-retry').click()
  ]);
  await report(hostCid).waitFor();
  assert.equal(mock.pageLoads, 2);
});

test('aux pane ignores a slow response after a newer host conversation is selected', { skip }, async t => {
  const delayedCid = 'slow-conversation';
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  const { page, report, select } = await fixture(t, { delayedCid, gate });
  await report(hostCid).waitFor();
  const [slow] = await Promise.all([
    page.waitForRequest(req => req.url().includes(delayedCid)),
    page.evaluate(cid => window.activate(cid), delayedCid)
  ]);
  await page.evaluate(cid => window.activate(cid), recentCid);
  await report(recentCid).waitFor();
  release();
  const response = await slow.response();
  if (response) await response.finished(); // Aborting the stale request is also valid.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await select.inputValue(), recentCid);
  assert.equal(await report(recentCid).isVisible(), true);
  assert.equal(await report(delayedCid).count(), 0);
});

test('pane matches live and saved names by ID, even outside recent files, and tracks a rename', { skip }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'file-wall-chat-'));
  const profile = join(root, 'test-browser');
  const env = {
    AGY_DEVTOOLS_PORT_FILE: join(profile, 'DevToolsActivePort'),
    ANTIGRAVITY_APP_DATA_DIR: root
  };
  const original = {};
  for (const key of Object.keys(env)) original[key] = process.env[key];
  Object.assign(process.env, env);
  let context;
  t.after(async () => {
    for (const [key, value] of Object.entries(original)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
    await context?.close();
    rmSync(root, { recursive: true, force: true });
  });

  const title = '图书馆借阅统计与月报';
  const prompt = '请汇总本月的借阅记录';
  const saved = 'saved-conversation';
  const unnamed = 'unnamed-conversation';
  const other = 'other-conversation';
  // The active chat deliberately has no files. The same first input in each
  // history file cannot be used to identify those conversations.
  mkdirSync(join(root, 'annotations'));
  for (const cid of [recentCid, saved, unnamed, other]) {
    const dir = join(root, 'brain', cid);
    const logs = join(dir, '.system_generated', 'logs');
    mkdirSync(logs, { recursive: true });
    writeFileSync(join(dir, 'chart.csv'), 'item,count');
    writeFileSync(join(logs, 'transcript.jsonl'), JSON.stringify({ type: 'USER_INPUT', content: prompt }));
  }
  writeFileSync(join(root, 'annotations', saved + '.pbtxt'), 'title: "原始记录"');
  writeFileSync(join(root, 'annotations', recentCid + '.pbtxt'), 'title: "旧名字"');
  const origin = await serve(t, () => new SdkResponse(
    '<div data-testid="conversation-row-sidebar" data-cascade-id="' + other + '">' +
    '<span class="truncate text-muted-foreground">2d</span><span class="truncate">原始记录</span></div>',
    { contentType: 'text/html; charset=utf-8' }
  ));
  context = await chromium.launchPersistentContext(profile, {
    executablePath, args: ['--remote-debugging-port=0']
  });
  const chat = context.pages()[0];
  await chat.goto(origin + '/c/' + hostCid);
  await chat.evaluate(({ hostCid, title, recentCid }) => {
    window.names = { [hostCid]: { title } };
    window.__agyNativeAdapter = {
      conversationDirectory: () => ({ byId: window.names }),
      store: () => ({ getState: () => ({
        trajectorySummaries: { summaries: {
          [recentCid]: { annotations: { title: '已重命名' }, summary: '自动标题' }
        } }
      }) })
    };
  }, { hostCid, title, recentCid });
  const cdp = createCdpInjector({ apiBase: '', token });
  const { server, port } = await startLocalApiServer(() => cdp, { token });
  t.after(() => { server.close(); server.closeAllConnections(); });
  const { select, pane } = await fixture(t, { apiBase: 'http://127.0.0.1:' + port });
  const options = select.locator('option');
  await options.filter({ hasText: title }).waitFor({ state: 'attached' });
  const text = await select.innerText();
  assert.ok(!text.includes(prompt) && !text.includes('旧名字') && !text.includes('自动标题'));
  assert.equal(await select.getAttribute('title'), '当前会话 · ' + title);
  assert.match(text, /已重命名/);
  assert.match(text, /原始记录 · saved-co/);
  assert.match(text, /原始记录 · other-co/);
  assert.match(text, /unnamed-/);

  await chat.evaluate(cid => { window.names[cid].title = '新的会话名'; }, hostCid);
  await pane.locator('.ptmod-ci-refbtn').click();
  await options.filter({ hasText: '新的会话名' }).waitFor({ state: 'attached' });
  assert.equal(await select.inputValue(), hostCid);
});

async function dragFixture(t) {
  const { buildInjectScript } = await import('../sidecars/chat_images/lib/ui-inject.mjs');
  const { realpathSync } = await import('node:fs');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'file-wall-drag-')));
  const previous = process.env.ANTIGRAVITY_APP_DATA_DIR;
  process.env.ANTIGRAVITY_APP_DATA_DIR = root;
  t.after(() => {
    if (previous == null) delete process.env.ANTIGRAVITY_APP_DATA_DIR;
    else process.env.ANTIGRAVITY_APP_DATA_DIR = previous;
    rmSync(root, { recursive: true, force: true });
  });
  // Identical relative IDs require the pane to use its selected history, not the chat URL.
  const name = '项目 report.csv';
  for (const cid of [hostCid, recentCid]) {
    const dir = join(root, 'brain', cid);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, name), 'contents,' + cid);
  }
  const { server, port } = await startLocalApiServer(() => null, { token });
  t.after(() => { server.close(); server.closeAllConnections(); });
  const apiBase = 'http://127.0.0.1:' + port;
  const { page } = await fixture(t, { apiBase });
  const paneUrl = page.url();
  const chatOrigin = await serve(t, () => new SdkResponse(`
    <!doctype html><style>
      main { width: 600px } p { height: 360px } textarea { width: 480px; height: 80px }
      iframe { position: absolute; right: 24px; top: 68px; width: 410px; height: 720px }
    </style>
    <main data-testid="conversation-view">
      <p>Message area</p>
      <div data-testid="agent-input-box"><textarea>Draft</textarea></div>
    </main>
    <iframe src="${paneUrl}"></iframe>`, { contentType: 'text/html; charset=utf-8' }
  ));
  await page.setViewportSize({ width: 1200, height: 850 });
  await page.goto(chatOrigin + '/c/' + hostCid);
  await page.evaluate(() => {
    window.calls = [];
    window.__agyNativeAdapter = {
      canAttachMention: () => true,
      attachFileToComposer(file, target) {
        window.calls.push([file.mode, file.kind, file.path, target.dataset.testid]);
        return { ok: true, mode: 'mention', kind: 'file', name: file.name };
      }
    };
  });
  await page.evaluate(buildInjectScript({ apiBase, token, version: 'test' }));
  const pane = page.frameLocator('iframe');
  await pane.locator('#convSel').selectOption(recentCid);
  const source = pane.locator('.ptmod-ci-open[title*="' + recentCid + '"]');
  await source.waitFor();
  const redemptions = [];
  page.on('request', req => {
    if (new URL(req.url()).pathname === '/api/drag-file' && req.method() === 'POST') {
      redemptions.push(req.postDataJSON());
    }
  });
  async function drag(action = 'drop', toX = 300, toY = 200) {
    // Playwright returns iframe element bounds in main-frame coordinates.
    const rect = await source.boundingBox();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 12 });
    if (action === 'outside') await page.locator('.ptmod-ci-drag').waitFor();
    else await page.locator('[data-testid="agent-input-box"][data-ptmod-ci-drop]').waitFor();
    if (action === 'escape') await page.keyboard.press('Escape');
    if (action === 'back') await page.mouse.move(x, y, { steps: 12 });
    await page.mouse.up();
    await page.locator('.ptmod-ci-drag').waitFor({ state: 'detached' });
    await pane.locator('.ptmod-ci-drag').waitFor({ state: 'detached' });
  }
  return { page, pane, source, drag, redemptions, path: join(root, 'brain', recentCid, name) };
}

test('cross-origin pane drops the historical file once, never on a click, Escape or release inside the pane', { skip }, async t => {
  const { page, pane, source, drag, redemptions, path } = await dragFixture(t);
  await pane.locator('.ptmod-ci-more').click();
  await pane.locator('.ptmod-ci-menu').waitFor();
  await page.keyboard.press('Escape');
  await source.click();
  await pane.getByText('contents,' + recentCid, { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await drag('back');
  await drag('escape');
  assert.equal(await pane.locator('.ptmod-ci-lb').count(), 0);
  assert.deepEqual(redemptions, []);
  assert.deepEqual(await page.evaluate(() => window.calls), []);
  await pane.locator('.ptmod-ci-view[data-view="list"]').click();
  await drag();
  await page.waitForFunction(() => window.calls.length);
  assert.equal(redemptions.length, 1);
  assert.deepEqual(Object.keys(redemptions[0]), ['ticket']);
  assert.deepEqual(await page.evaluate(() => window.calls), [['mention', 'file', path, 'agent-input-box']]);
  assert.equal(await page.locator('textarea').inputValue(), 'Draft');
  assert.equal(await pane.locator('.ptmod-ci-lb').count(), 0);
  assert.deepEqual(await pane.locator('body').evaluate(() => window.violations), []);
});

test('narrow pane drops on messages and blank space reach a sibling Lexical composer exactly once', { skip }, async t => {
  const { page, drag, redemptions, path } = await dragFixture(t);
  await page.setViewportSize({ width: 791, height: 712 });
  await page.evaluate(() => {
    Object.assign(document.querySelector('iframe').style, { width: '484px', right: '8px', height: '620px' });
    document.querySelector('main').outerHTML = `
      <div id="root" style="width:280px">
        <aside style="height:110px"><input type="search" value="Unrelated"></aside>
        <div style="display:flex; flex-direction:column; justify-content:space-between; height:560px">
          <div data-testid="conversation-view" style="height:180px">Message area</div>
          <div data-testid="agent-input-box" style="height:90px">
            <div contenteditable="true" data-lexical-editor="true" role="textbox">Draft</div>
          </div>
        </div>
      </div>`;
  });
  await drag('outside', 100, 18);
  assert.deepEqual(redemptions, []);
  for (const [i, y] of [200, 405].entries()) {
    await drag('drop', 100, y);
    await page.waitForFunction(n => window.calls.length >= n, i + 1);
    assert.equal(redemptions.length, i + 1);
    assert.deepEqual(await page.evaluate(() => window.calls), Array(i + 1).fill(['mention', 'file', path, 'agent-input-box']));
    assert.equal(await page.locator('[data-ptmod-ci-drop]').count(), 0);
  }
  assert.equal(await page.locator('[data-lexical-editor]').textContent(), 'Draft');
  assert.equal(await page.locator('aside input').inputValue(), 'Unrelated');
});

test('cross-origin pane drop cannot reach a different chat while the ticket is being redeemed', { skip }, async t => {
  const { page, drag } = await dragFixture(t);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  await page.route('**/api/drag-file?*', async route => {
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  });
  const [request] = await Promise.all([
    page.waitForRequest(req => new URL(req.url()).pathname === '/api/drag-file' && req.method() === 'POST'),
    drag()
  ]);
  await page.evaluate(() => history.pushState({}, '', '/c/different-conversation'));
  release();
  const response = await request.response();
  if (response) {
    await response.finished();
    assert.equal(response.status(), 200);
  }
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.deepEqual(await page.evaluate(() => window.calls), []);
  assert.equal(await page.locator('textarea').inputValue(), 'Draft');
});

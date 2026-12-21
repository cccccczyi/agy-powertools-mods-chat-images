import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import test, { after, before } from 'node:test';
import { buildInjectScript } from '../sidecars/chat_images/lib/ui-inject.mjs';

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

const apiBase = 'http://127.0.0.1:12345';
const cid = 'drag-conversation';
const file = { path: '/project/my report.csv', uri: 'file:///project/my%20report.csv', name: 'my report.csv', size: 245 };
const item = {
  id: 'report-id', kind: 'doc', ext: 'CSV', source: 'ref', previewable: true,
  name: file.name, displayPath: file.path, size: file.size, mtimeMs: 1710000000000
};
const draft = 'before|after';

async function fixture(t, { native = true, rich = false, gate } = {}) {
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1280, height: 900 } });
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(3000);
  const editor = rich
    ? `<div id="editor" contenteditable="true" role="textbox">${draft}</div>`
    : `<textarea id="editor">${draft}</textarea>`;
  await page.route('**/*', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === '/api/resources') return route.fulfill({ json: { items: [item] } });
    if (path === '/api/drag-file') {
      requests.push({ method: req.method(), body: req.postDataJSON() });
      const reply = () => route.fulfill({ json: { ok: true, file } });
      return gate ? gate.then(reply) : reply();
    }
    if (path === '/api/preview') return route.fulfill({ json: { ok: true, text: 'report contents' } });
    if (path === '/c/' + cid) return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><style>
        main { width: 560px } p { height: 360px } #editor { width: 520px; height: 90px }
      </style><main data-testid="conversation-view">
        <p>Message <img alt="diagram" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"></p>
        <div data-testid="agent-input-box">${editor}</div>
      </main><aside><textarea>Unrelated search</textarea></aside>`
    });
    return route.abort();
  });
  await page.goto(apiBase + '/c/' + cid);
  await page.evaluate(native => {
    window.mentions = [];
    window.inputs = 0;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async path => { window.copied = path; } } });
    document.querySelector('#editor').addEventListener('input', () => window.inputs++);
    if (native) window.__agyNativeAdapter = {
      canAttachMention: () => true,
      attachFileToComposer(file, root) {
        window.mentions.push({ file, target: root?.dataset.testid });
        return { ok: true, mode: 'mention', kind: 'file', name: file.name };
      }
    };
  }, native);
  await page.evaluate(buildInjectScript({ apiBase, token: 'test' }));
  await page.keyboard.press('Alt+i');
  const local = page.locator('.ptmod-ci-card[data-id="report-id"] .ptmod-ci-open');
  const image = page.locator('.ptmod-ci-card[data-id^="dom:"] .ptmod-ci-open');
  await local.waitFor();
  const composer = page.locator('#editor');
  const text = () => composer.evaluate(el => el.value ?? el.textContent);
  const mentions = () => page.evaluate(() => window.mentions);
  // Exercise pointer capture and click suppression with real mouse events.
  async function drag({ source = local, target = 'main p', cancel, back } = {}) {
    const a = await source.boundingBox();
    const b = await page.locator(target).boundingBox();
    const x = a.x + a.width / 2;
    const y = a.y + a.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
    if (cancel) await page.keyboard.press('Escape');
    if (back) await page.mouse.move(x, y, { steps: 6 });
    await page.mouse.up();
  }
  return { page, local, image, composer, requests, text, mentions, drag };
}

for (const [view, target] of [['grid', 'main p'], ['list', '#editor']]) {
  test(`drag from ${view} attaches exactly one file to the conversation without changing the draft`, { skip }, async t => {
    const { page, drag, requests, text, mentions } = await fixture(t);
    await page.locator('.ptmod-ci-view[data-view="' + view + '"]').click();
    await drag({ target });
    await page.waitForFunction(() => window.mentions.length);
    assert.deepEqual(requests, [{ method: 'POST', body: { cid, id: item.id } }]);
    assert.deepEqual(await mentions(), [{ file: { mode: 'mention', kind: 'file', ...file }, target: 'agent-input-box' }]);
    assert.equal(await text(), draft);
    assert.equal(await page.locator('.ptmod-ci-lb').count(), 0);
  });
}

test('Escape, dropping back on the card and dragging a pathless image do not trigger file actions', { skip }, async t => {
  const { page, local, image, drag, mentions, requests, text } = await fixture(t);
  await drag({ cancel: true });
  await drag({ back: true });
  await drag({ source: image });
  await drag({ target: 'aside textarea' });
  assert.deepEqual(requests, []);
  assert.deepEqual(await mentions(), []);
  assert.equal(await page.evaluate(() => window.copied), undefined);
  assert.equal(await page.locator('aside textarea').inputValue(), 'Unrelated search');
  assert.equal(await text(), draft);
  assert.equal(await page.locator('.ptmod-ci-lb').count(), 0);
  await local.click();
  await page.getByText('report contents', { exact: true }).waitFor();
});

for (const rich of [false, true]) {
  test(`without a native adapter, drop inserts a path at the ${rich ? 'contenteditable' : 'textarea'} caret`, { skip }, async t => {
    const { page, composer, drag, text } = await fixture(t, { native: false, rich });
    await composer.evaluate(el => {
      el.focus();
      const offset = 'before|'.length;
      if (el.isContentEditable) window.getSelection().collapse(el.firstChild, offset);
      else el.setSelectionRange(offset, offset);
    });
    await drag();
    await page.waitForFunction(() => window.inputs > 0);
    const value = await text();
    assert.ok(value.startsWith('before|') && value.endsWith('after'), value);
    assert.equal(value.split(file.path).length, 2, value);
  });
}

test('the overview host can contain the chat, but its panel and a second input are not drop targets', { skip }, async t => {
  const { page, drag, text, mentions, requests } = await fixture(t, { rich: true });
  await page.evaluate(() => {
    const main = document.querySelector('main');
    main.dataset.testid = 'overview-panel-host';
    main.insertAdjacentHTML('beforeend', '<div data-testid="overview-panel">Overview</div>');
    const el = document.querySelector('#editor');
    el.dataset.lexicalEditor = 'true';
    el.insertAdjacentHTML('afterend', '<textarea id="notes">Notes</textarea>');
    window.__agyNativeAdapter.readComposerDraft = () => ({ snapshot: { json: JSON.stringify(window.mentions) } });
  });
  await drag({ target: '[data-testid="overview-panel"]' });
  await drag({ target: '#notes' });
  assert.deepEqual(requests, []);
  await drag();
  await page.waitForFunction(() => window.mentions.length);
  assert.equal((await mentions()).length, 1);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'editor');
  assert.equal(await page.locator('#notes').inputValue(), 'Notes');
  assert.equal(await text(), draft);
});

test('an unmarked transcript can share a container with a single composer but not guess between two', { skip }, async t => {
  const { page, drag, requests, mentions } = await fixture(t);
  await page.evaluate(() => {
    const main = document.querySelector('main');
    const host = document.createElement('div');
    host.style.width = '560px';
    host.append(...main.childNodes);
    main.replaceWith(host);
    host.insertAdjacentHTML('beforeend', '<div class="surface-composer-card"><textarea></textarea></div>');
  });
  await drag({ target: 'p' });
  assert.deepEqual(requests, []);
  await page.locator('.ptmod-ci-toast').waitFor();
  await page.locator('.surface-composer-card').evaluate(el => el.remove());
  await drag({ target: 'p' });
  await page.waitForFunction(() => window.mentions.length);
  assert.equal((await mentions()).length, 1);
});

test('the host can resolve an unlabelled editor by its native Lexical root', { skip }, async t => {
  const { page, drag, mentions, text } = await fixture(t, { rich: true });
  await page.evaluate(() => {
    const el = document.querySelector('#editor');
    el.parentElement.removeAttribute('data-testid');
    el.dataset.testid = 'native-editor';
    window.__agyNativeAdapter.findComposer = () => ({ editor: { getRootElement: () => el } });
  });
  await drag();
  await page.waitForFunction(() => window.mentions.length);
  assert.equal((await mentions())[0].target, 'native-editor');
  assert.equal(await text(), draft);
});

test('a native success with an unchanged Lexical document falls back to one path', { skip }, async t => {
  const { page, drag, text, mentions } = await fixture(t, { rich: true });
  await page.evaluate(() => {
    window.__agyNativeAdapter.readComposerDraft = () => ({ snapshot: { json: '{"root":"unchanged"}' } });
  });
  await drag();
  await page.waitForFunction(() => window.inputs === 1);
  assert.equal((await mentions()).length, 1);
  assert.equal((await text()).replace(file.path, ''), draft);
  assert.equal(await page.evaluate(() => window.copied), undefined);
});

test('an unrecognized chat editor offers a path copy and never writes into other text fields', { skip }, async t => {
  const { page, drag, text } = await fixture(t, { native: false });
  await page.evaluate(() => document.querySelector('#editor').parentElement.removeAttribute('data-testid'));
  await drag();
  await page.waitForFunction(() => window.copied);
  assert.equal(await page.evaluate(() => window.copied), file.path);
  assert.equal(await text(), draft);
  assert.equal(await page.locator('aside textarea').inputValue(), 'Unrelated search');
});

test('a read-only editor and rejected native mention fall back to copying the exact path', { skip }, async t => {
  const { page, drag, text, mentions } = await fixture(t);
  await page.evaluate(() => {
    window.__agyNativeAdapter.attachFileToComposer = () => { throw new Error('Unsupported'); };
    document.querySelector('#editor').readOnly = true;
  });
  await drag();
  await page.waitForFunction(() => window.copied);
  assert.equal(await page.evaluate(() => window.copied), file.path);
  assert.equal(await text(), draft);
  assert.deepEqual(await mentions(), []);
});

test('a rejected native mention inserts one path after selected text without overwriting it', { skip }, async t => {
  const { page, drag, text } = await fixture(t);
  await page.evaluate(() => {
    window.__agyNativeAdapter.attachFileToComposer = () => ({ ok: false });
    const editor = document.querySelector('#editor');
    editor.focus();
    editor.setSelectionRange(2, 'before|'.length);
  });
  await drag();
  await page.waitForFunction(() => window.inputs > 0);
  assert.equal(await text(), 'before|' + file.path + 'after');
  assert.equal(await page.evaluate(() => window.copied), undefined);
});

for (const [reason, change] of [
  ['the composer owner changes', () => { window.__agyNativeAdapter.composerCascadeId = () => 'another-conversation'; }],
  ['the URL changes', () => history.pushState({}, '', '/c/another-conversation')]
]) {
  test(`the drop is cancelled when ${reason} during validation`, { skip }, async t => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    t.after(() => release());
    const { page, drag, mentions, text } = await fixture(t, { gate });
    const [request] = await Promise.all([
      page.waitForRequest(req => new URL(req.url()).pathname === '/api/drag-file'),
      drag()
    ]);
    await page.evaluate(change);
    release();
    const response = await request.response();
    if (response) await response.finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await mentions(), []);
    assert.equal(await text(), draft);
    assert.equal(await page.evaluate(() => window.copied), undefined);
  });
}

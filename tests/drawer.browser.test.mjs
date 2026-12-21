import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import test, { after, before } from 'node:test';
import { buildInjectScript } from '../sidecars/chat_images/lib/ui-inject.mjs';

// Optional browser suite. Playwright can be on NODE_PATH and Chromium on CHROMIUM_PATH.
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
const script = buildInjectScript({ apiBase, token: 'test' });
const items = Array.from({ length: 60 }, (_, i) => {
  const ext = i === 11 ? 'TXT' : 'CSV';
  const name = (i < 12 ? 'report-' : 'data-') + (i + 1) + '.' + ext.toLowerCase();
  return {
    id: 'file-' + i, kind: 'doc', name, ext, displayPath: 'C:/results/' + name, folderHint: 'results',
    source: 'ref', size: 1000 + i, mtimeMs: 1700000000000 + i * 1000, previewable: true
  };
});
for (const [index, parent] of [[12, 'a'], [13, 'b']]) {
  const name = 'long_filename_with_different_parent_directories.csv';
  Object.assign(items[index], { name, folderHint: parent + '/out', displayPath: 'C:/' + parent + '/out/' + name });
}

async function open(page) {
  await page.goto(apiBase + '/c/test-conversation');
  await page.evaluate(script);
  await page.keyboard.press('Alt+i');
  await page.locator('.ptmod-ci-card[data-id]').first().waitFor();
}

async function fixture(t, files = items) {
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  t.after(() => assert.deepEqual(pageErrors, [], 'unexpected errors in injected script'));
  t.after(() => page.close());
  page.setDefaultTimeout(3000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async path => { window.copied = path; } } });
  });
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/resources') return route.fulfill({ json: { items: files } });
    if (path === '/api/preview') return route.fulfill({ json: { ok: true, text: 'column_1,column_2' } });
    if (path === '/api/reveal') return route.fulfill({ json: { ok: true } });
    if (path.startsWith('/c/')) return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><body style="background:white">
        <img alt="diagram" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E">`
    });
    return route.abort();
  });
  await open(page);
  const drawer = page.locator('.ptmod-ci-drawer');
  return {
    page, drawer, cards: drawer.locator('.ptmod-ci-card[data-id]'),
    view: value => drawer.locator('.ptmod-ci-view[data-view="' + value + '"]').click(),
    density: value => drawer.locator('.ptmod-ci-density').selectOption(value)
  };
}

async function checkLayout(drawer, columns, minimum) {
  const layout = await drawer.locator('.ptmod-ci-body').evaluate(body => {
    const bounds = body.getBoundingClientRect();
    const cards = Array.from(body.querySelectorAll('.ptmod-ci-card'), card => card.getBoundingClientRect());
    return {
      columns: cards.filter(c => c.top === cards[0].top).length,
      visible: cards.filter(c => c.top >= bounds.top && c.bottom <= bounds.bottom).length,
      overflow: body.scrollWidth > body.clientWidth
    };
  });
  assert.equal(layout.columns, columns);
  assert.equal(layout.overflow, false);
  assert.ok(layout.visible >= minimum, 'fully visible files: ' + layout.visible);
}

test('application colors and list glyphs follow the extension across themes and densities', { skip }, async t => {
  const groups = {
    word: ['doc', 'DocX', 'WPS', 'ODT'],
    excel: ['XLSX', 'XLS', 'CSV', 'TSV', 'ET', 'ODS'],
    powerpoint: ['PPT', 'PPTX', 'DPS', 'ODP'],
    pdf: ['PDF']
  };
  const formats = Object.values(groups).flat().concat('MD');
  const files = formats.map(ext => ({ ...items[0], ext, id: ext, name: 'report.' + ext }));
  const { page, drawer, view, density } = await fixture(t, files);
  const readIcons = () => drawer.locator('.ptmod-ci-leaf').evaluateAll(icons => Object.fromEntries(icons.map(el => {
    const id = el.closest('[data-id]').dataset.id;
    const glyph = el.querySelector('rect') || el.lastElementChild;
    const color = getComputedStyle(glyph)[glyph.tagName === 'rect' ? 'fill' : 'stroke'];
    return [id, { color, tone: el.dataset.tone, shape: glyph.getAttribute('d') }];
  })));
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') {
      await page.evaluate(() => { document.body.style.background = '#202125'; });
      await drawer.locator('.ptmod-ci-refbtn').click();
      await page.locator('.ptmod-ci-wall[data-ptmod-theme="dark"]').waitFor();
    }
    const grid = await readIcons();
    assert.equal(grid.DocX.color, theme === 'light' ? 'rgb(24, 90, 189)' : 'rgb(128, 181, 255)');
    assert.equal(new Set(['DocX', 'XLSX', 'PPTX', 'PDF', 'MD'].map(ext => grid[ext].color)).size, 5);
    for (const [tone, exts] of Object.entries(groups)) {
      for (const ext of exts) {
        assert.equal(grid[ext].tone, tone);
        assert.equal(grid[ext].color, grid[exts[0]].color);
      }
    }
    await density('standard');
    assert.deepEqual(await readIcons(), grid);
    await view('list');
    const list = await readIcons();
    for (const ext of formats) assert.equal(list[ext].color, grid[ext].color);
    assert.equal(new Set(['DocX', 'XLSX', 'PPTX', 'PDF'].map(ext => list[ext].shape)).size, 4);
    await density('compact');
    assert.deepEqual(await readIcons(), list);
    await view('grid');
  }
});

test('drawer fits compact grids and rows, keeps the visible file and restores preferences', { skip }, async t => {
  const { page, drawer, cards, view, density } = await fixture(t);
  assert.equal(await drawer.getAttribute('data-view'), 'grid');
  assert.equal(await drawer.getAttribute('data-density'), 'compact');
  assert.equal(await drawer.locator('.ptmod-ci-ftoggle').getAttribute('aria-expanded'), 'false');
  await checkLayout(drawer, 2, 12);
  await view('list');
  await checkLayout(drawer, 1, 18);
  const id = await cards.nth(25).getAttribute('data-id');
  await cards.nth(25).evaluate(el => el.scrollIntoView({ block: 'start' }));
  await view('grid');
  await density('standard');
  await view('list');
  const top = await drawer.locator('.ptmod-ci-body').boundingBox();
  const anchor = await drawer.locator('.ptmod-ci-card[data-id="' + id + '"]').boundingBox();
  assert.ok(Math.abs(anchor.y - top.y) < 20, 'same file stays at the top');
  await open(page);
  assert.equal(await drawer.getAttribute('data-view'), 'list');
  assert.equal(await drawer.getAttribute('data-density'), 'standard');
  await checkLayout(drawer, 1, 13);
  await view('grid');
  await checkLayout(drawer, 2, 6);
  await page.setViewportSize({ width: 348, height: 900 });
  await checkLayout(drawer, 1, 3);
  await view('list');
  await checkLayout(drawer, 1, 10);
});

test('drawer preserves search, facets and numeric sort between layouts', { skip }, async t => {
  const { drawer, cards, view, density } = await fixture(t);
  await drawer.locator('.ptmod-ci-search').fill('report');
  assert.equal(await cards.count(), 12);
  const toggle = drawer.locator('.ptmod-ci-ftoggle');
  await toggle.click();
  await drawer.locator('.ptmod-ci-extsel').selectOption('CSV');
  await toggle.click();
  assert.equal(await cards.count(), 11);
  await checkLayout(drawer, 2, 11);
  await view('list');
  const name = drawer.locator('button[data-sort="name"]');
  await name.click();
  const ids = () => cards.evaluateAll(rows => rows.map(row => row.dataset.id));
  const ascending = items.slice(0, 11).map(item => item.id);
  assert.deepEqual(await ids(), ascending);
  await name.click();
  await density('standard');
  await view('grid');
  assert.equal(await drawer.locator('.ptmod-ci-sortsel').inputValue(), 'name_desc');
  assert.equal(await drawer.locator('.ptmod-ci-search').inputValue(), 'report');
  assert.deepEqual(await ids(), ascending.reverse());
});

test('drawer offers path actions only for local files and dismisses the menu before the drawer', { skip }, async t => {
  const { page, drawer, cards, view } = await fixture(t);
  await cards.first().locator('.ptmod-ci-copy').click();
  assert.equal(await page.evaluate(() => window.copied), items.at(-1).displayPath);
  await view('list');
  const menu = drawer.locator('.ptmod-ci-menu');
  await cards.first().locator('.ptmod-ci-more').click();
  assert.match(await menu.innerText(), /定位/);
  const [request] = await Promise.all([
    page.waitForRequest(req => new URL(req.url()).pathname === '/api/reveal'),
    menu.getByText(/文件夹/).click()
  ]);
  assert.equal(request.postDataJSON().id, items.at(-1).id);
  await drawer.locator('.ptmod-ci-search').fill('diagram');
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.locator('.ptmod-ci-copy').count(), 0);
  await cards.locator('.ptmod-ci-more').click();
  assert.doesNotMatch(await menu.innerText(), /文件夹|复制路径/);
  await page.keyboard.press('Escape');
  assert.equal(await menu.isVisible(), false);
  assert.equal(await drawer.isVisible(), true);
  assert.ok(await cards.locator('.ptmod-ci-more').evaluate(el => el === document.activeElement));
  await cards.locator('.ptmod-ci-open').click();
  await page.locator('.ptmod-ci-lb-img').waitFor();
});

test('list disambiguates names and the standard grid restores the focused action after refresh', { skip }, async t => {
  const { page, drawer, cards, view, density } = await fixture(t);
  await view('list');
  await drawer.locator('.ptmod-ci-search').fill('different_parent');
  assert.deepEqual(await cards.locator('.ptmod-ci-hint').allTextContents(), ['b/out', 'a/out']);
  assert.match(await cards.first().locator('.ptmod-ci-suffix').textContent(), /\.csv$/);
  await cards.first().locator('.ptmod-ci-open').click();
  await page.locator('.ptmod-ci-pv-lt').getByText('column_1,column_2').waitFor();
  await page.keyboard.press('Escape');
  await view('grid');
  await density('standard');
  const folderAction = cards.first().locator('[data-action="wall"]');
  await folderAction.focus();
  const before = await folderAction.elementHandle();
  await page.evaluate(() => window.__ptmodChatImagesState.openGallery());
  await page.waitForFunction(el => !el.isConnected, before);
  assert.ok(await folderAction.evaluate(el => el === document.activeElement));
});

test('short windows keep advanced filters reachable, respecting saved expansion', { skip }, async t => {
  const { page, drawer } = await fixture(t);
  await drawer.locator('.ptmod-ci-ftoggle').click();
  await page.setViewportSize({ width: 320, height: 400 });
  await open(page);
  assert.equal(await drawer.locator('.ptmod-ci-ftoggle').getAttribute('aria-expanded'), 'true');
  await drawer.locator('.ptmod-ci-pvtoggle').check();
  assert.ok(await drawer.locator('.ptmod-ci-pvtoggle').isChecked());
  assert.ok(await drawer.locator('.ptmod-ci-body').evaluate(el => el.clientHeight >= 34));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { isChatTargetUrl } from '../sidecars/chat_images/lib/cdp.mjs';
import { buildInjectScript } from '../sidecars/chat_images/lib/ui-inject.mjs';
import { startLocalApiServer } from '../sidecars/chat_images/main.mjs';
import {
  classifyResourceKind,
  extractConversationTitle,
  isValidCid,
  listRecentImageConversations,
  readSafeTextPreview,
  resolveSafeImageFile,
  scanConversationResources,
  scanTextForLinks
} from '../sidecars/chat_images/lib/scanner.mjs';

test('classifyResourceKind categorizes image, media, package, code, doc, other', () => {
  assert.equal(classifyResourceKind('shot.png'), 'image');
  assert.equal(classifyResourceKind('anim.apng'), 'image');
  assert.equal(classifyResourceKind('clip.mp4'), 'media');
  assert.equal(classifyResourceKind('voice.mp3'), 'media');
  assert.equal(classifyResourceKind('setup.exe'), 'package');
  assert.equal(classifyResourceKind('app.apk'), 'package');
  assert.equal(classifyResourceKind('split.apks'), 'package');
  assert.equal(classifyResourceKind('bundle.zip'), 'package');
  assert.equal(classifyResourceKind('main.mjs'), 'code');
  assert.equal(classifyResourceKind('install.ps1'), 'code');
  assert.equal(classifyResourceKind('Hook.smali'), 'code');
  assert.equal(classifyResourceKind('fix.patch'), 'code');
  assert.equal(classifyResourceKind('Dockerfile'), 'code');
  assert.equal(classifyResourceKind('Makefile'), 'code');
  assert.equal(classifyResourceKind('README.md'), 'doc');
  assert.equal(classifyResourceKind('report.wps'), 'doc');
  assert.equal(classifyResourceKind('subs.srt'), 'doc');
  assert.equal(classifyResourceKind('backup.bin'), 'other');
  assert.equal(classifyResourceKind('font.ttf'), 'other');
});

test('isValidCid rejects traversal and malformed ids', () => {
  assert.equal(isValidCid('3f070c07-29cb-43d8-88a4-bf2ccec1bd4f'), true);
  assert.equal(isValidCid('../../config'), false);
  assert.equal(isValidCid('abc'), false);
});

test('isChatTargetUrl matches http and https loopback chat pages only', () => {
  assert.equal(isChatTargetUrl('http://127.0.0.1:62834/c/3f070c07?project=x'), true);
  assert.equal(isChatTargetUrl('https://127.0.0.1:45124/c/conv-mods'), true);
  assert.equal(isChatTargetUrl('https://localhost:3000/c/12345678'), true);
  assert.equal(isChatTargetUrl('https://example.com/c/12345678'), false);
  assert.equal(isChatTargetUrl('http://127.0.0.1:62834/settings'), false);
});

test('buildInjectScript outputs syntactically valid JS without broken regex escapes', () => {
  const script = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: '1.2.3' });
  assert.doesNotThrow(() => new Function(script));
  assert.ok(script.includes(String.raw`rgba?\((\d+),\s*(\d+),\s*(\d+)`));
});

test('scanConversationResources and resolveSafeImageFile confine paths safely', () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-test-'));
  try {
    const cid = 'test-conv-12345678';
    const brain = join(root, 'brain', cid);
    mkdirSync(join(brain, '.user_uploaded'), { recursive: true });
    mkdirSync(join(brain, 'scratch', 'extracted'), { recursive: true });
    writeFileSync(join(brain, '.user_uploaded', 'pic.png'), 'PNG');
    writeFileSync(join(brain, 'scratch', 'build.ps1'), 'Write-Output 1');
    writeFileSync(join(brain, 'scratch', 'extracted', 'skip.png'), 'SKIP');

    const env = { ANTIGRAVITY_APP_DATA_DIR: root };
    const items = scanConversationResources(cid, { env, forceFresh: true });
    assert.equal(items.length, 2);
    assert.ok(items.some(x => x.name === 'pic.png' && x.kind === 'image' && x.source === 'upload'));
    assert.ok(items.some(x => x.name === 'build.ps1' && x.kind === 'code' && x.source === 'scratch'));

    const safeImg = resolveSafeImageFile(cid, '.user_uploaded/pic.png', { env });
    assert.ok(safeImg.endsWith('pic.png'));
    assert.equal(resolveSafeImageFile(cid, '../../evil.png', { env }), '');
    assert.equal(resolveSafeImageFile(cid, 'scratch/build.ps1', { env }), '');

    const pv = readSafeTextPreview(join(brain, 'scratch', 'build.ps1'));
    assert.equal(pv.ok, true);
    assert.equal(pv.text, 'Write-Output 1');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('readSafeTextPreview rejects binary files and avoids split UTF-8 tails', () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-pv-'));
  try {
    const binFile = join(root, 'fake.dat');
    writeFileSync(binFile, Buffer.from([0x41, 0x42, 0x00, 0x43]));
    const binRes = readSafeTextPreview(binFile);
    assert.equal(binRes.ok, false);
    assert.equal(binRes.binary, true);

    const utfFile = join(root, 'zh.txt');
    writeFileSync(utfFile, 'abc中文', 'utf8');
    const cutRes = readSafeTextPreview(utfFile, 5);
    assert.equal(cutRes.ok, true);
    assert.equal(cutRes.truncated, true);
    assert.equal(cutRes.text, 'abc');
    assert.equal(cutRes.text.includes('\uFFFD'), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('extractConversationTitle and transcript ref ordering use message timestamp and multi-arg tool calls', () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-ref-'));
  try {
    const cid = 'conv-refs-87654321';
    const brain = join(root, 'brain', cid);
    const logs = join(brain, '.system_generated', 'logs');
    const extDir = join(root, 'workspace');
    mkdirSync(logs, { recursive: true });
    mkdirSync(extDir, { recursive: true });

    const newImg = join(brain, 'shot.png');
    const oldScript = join(extDir, 'legacy-deploy.ps1');
    writeFileSync(newImg, 'PNG');
    writeFileSync(oldScript, 'Write-Output "ok"');
    const t2020 = new Date('2020-01-01T00:00:00Z');
    utimesSync(oldScript, t2020, t2020);
    const tNewImg = new Date('2026-12-18T01:00:00Z');
    utimesSync(newImg, tNewImg, tNewImg);

    const lines = [
      JSON.stringify({
        type: 'USER_INPUT',
        created_at: '2026-12-18T02:00:00Z',
        content: '<USER_REQUEST>\n检查部署脚本是否正常\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nignore\n</ADDITIONAL_METADATA>'
      }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: '2026-12-18T03:00:00Z',
        content: 'Checked deployment script.',
        tool_calls: [{ name: 'batch', args: { paths: [oldScript] } }]
      })
    ].join('\n');
    writeFileSync(join(logs, 'transcript.jsonl'), lines, 'utf8');

    const env = { ANTIGRAVITY_APP_DATA_DIR: root };
    assert.equal(extractConversationTitle(cid, { env }), '检查部署脚本是否正常');

    const items = scanConversationResources(cid, { env, forceFresh: true });
    assert.equal(items.length, 2);
    assert.equal(items[0].name, 'shot.png');
    assert.equal(items[1].name, 'legacy-deploy.ps1');
    assert.ok(items[1].sortTimeMs >= Date.parse('2026-12-18T03:00:00Z'));

    const convs = listRecentImageConversations({ env });
    assert.equal(convs.length, 1);
    assert.equal(convs[0].title, '检查部署脚本是否正常');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('scanConversationResources preserves media, extensionless engineering files, and kept binaries in refs', () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-fmt-'));
  try {
    const cid = 'conv-fmts-11223344';
    const brain = join(root, 'brain', cid);
    const logs = join(brain, '.system_generated', 'logs');
    const ws = join(root, 'proj');
    mkdirSync(logs, { recursive: true });
    mkdirSync(join(brain, 'scratch'), { recursive: true });
    mkdirSync(ws, { recursive: true });

    const mp4 = join(brain, 'demo.mp4');
    const dockerfile = join(ws, 'Dockerfile');
    const font = join(ws, 'ui.ttf');
    const db = join(ws, 'app.sqlite');
    const mp3 = join(ws, 'clip.mp3');
    const junk = join(ws, 'temp.tmp');
    const sub = join(brain, 'scratch', 'subs.srt');
    const gitignore = join(ws, '.gitignore');
    writeFileSync(mp4, 'MP4');
    writeFileSync(dockerfile, 'FROM node:22');
    writeFileSync(font, 'TTF');
    writeFileSync(db, 'SQLITE');
    writeFileSync(mp3, 'MP3');
    writeFileSync(junk, 'TMP');
    writeFileSync(sub, '1\n00:00:00,000 --> 00:00:01,000\nhello');
    writeFileSync(gitignore, 'node_modules/');

    const logLine = JSON.stringify({
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-18T05:00:00Z',
      content: `Files: ${dockerfile}`,
      tool_calls: [{ name: 'batch', args: { paths: [font, db, mp3, junk, gitignore] } }]
    });
    writeFileSync(join(logs, 'transcript.jsonl'), logLine, 'utf8');

    const env = { ANTIGRAVITY_APP_DATA_DIR: root };
    const items = scanConversationResources(cid, { env, forceFresh: true });
    const byName = Object.fromEntries(items.map(x => [x.name, x]));
    assert.equal(byName['demo.mp4']?.kind, 'media');
    assert.equal(byName['demo.mp4']?.mediaType, 'video');
    assert.equal(byName['clip.mp3']?.kind, 'media');
    assert.equal(byName['clip.mp3']?.mediaType, 'audio');
    assert.equal(byName['Dockerfile']?.kind, 'code');
    assert.equal(byName['Dockerfile']?.previewable, true);
    assert.equal(byName['ui.ttf']?.kind, 'other');
    assert.equal(byName['app.sqlite']?.kind, 'other');
    assert.equal(byName['subs.srt']?.kind, 'doc');
    assert.equal(byName['subs.srt']?.previewable, true);
    assert.equal(byName['.gitignore']?.kind, 'code');
    assert.equal(byName['temp.tmp'], undefined);
    assert.equal(resolveSafeImageFile(cid, 'demo.mp4', { env }), '');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('aux pane inline script is syntactically valid and free of innerHTML/eval', () => {
  const mainSrc = readFileSync(new URL('../sidecars/chat_images/main.mjs', import.meta.url), 'utf8');
  const scriptMatch = mainSrc.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'aux pane script tag not found');
  const unescaped = scriptMatch[1]
    .replace('${cfg}', '{}')
    .replace(/\\\\/g, '\\');
  assert.doesNotThrow(() => new Function(unescaped));
  assert.equal(/\.innerHTML\s*=|\beval\s*\(/.test(unescaped), false);

  const injectScript = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: '1.2.3' });
  assert.equal(/\.innerHTML\s*=|\beval\s*\(/.test(injectScript), false);
});

test('inject script multi-dimensional filters handle search, facets, time, size, previewable, and sort', () => {
  const script = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: '1.2.3' });
  const now = Date.now();
  const sampleItems = [
    { id: '1', name: 'authService.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: '.../src/auth', relPath: '', displayPath: 'C:/repo/src/auth/authService.ts', previewable: true, size: 4096, mtimeMs: now - 3600000, sortTimeMs: now - 3600000 },
    { id: '2', name: 'auth.test.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: '.../src/auth', relPath: '', displayPath: 'C:/repo/src/auth/auth.test.ts', previewable: true, size: 20480, mtimeMs: now - 2 * 86400000, sortTimeMs: now - 2 * 86400000 },
    { id: '3', name: 'shot-2.png', ext: 'PNG', kind: 'image', source: 'upload', folderHint: '.user_uploaded', relPath: '.user_uploaded/shot-2.png', displayPath: 'C:/brain/c1/.user_uploaded/shot-2.png', previewable: false, size: 2 * 1048576, mtimeMs: now - 10 * 86400000, sortTimeMs: now - 10 * 86400000 },
    { id: '4', name: 'app.apk', ext: 'APK', kind: 'package', source: 'artifact', folderHint: '会话根目录', relPath: 'app.apk', displayPath: 'C:/brain/c1/app.apk', previewable: false, size: 15 * 1048576, mtimeMs: now - 40 * 86400000, sortTimeMs: now - 40 * 86400000 },
    { id: '5', name: 'shot-10.png', ext: 'PNG', kind: 'image', source: 'scratch', folderHint: 'scratch', relPath: 'scratch/shot-10.png', displayPath: 'C:/brain/c1/scratch/shot-10.png', previewable: false, size: 51200, mtimeMs: now - 1800000, sortTimeMs: now - 1800000 }
  ];

  // Extract pure helper block from generated script to exercise real logic without full browser DOM
  const startIdx = script.indexOf('function parseSearchQuery(');
  const endIdx = script.indexOf('function flipSortDirection(');
  assert.ok(startIdx > 0 && endIdx > startIdx, 'filter helpers not found');
  const helperCode = script.slice(startIdx, endIdx);

  const ctx = {
    state: {
      items: sampleItems,
      lang: 'zh',
      search: '',
      filter: 'all',
      sourceFilter: 'all',
      extFilter: 'all',
      folderFilter: 'all',
      timeFilter: 'all',
      sizeFilter: 'all',
      previewOnly: false,
      sortMode: 'time_desc'
    },
    tr: k => (k === 'convRoot' ? 'Conv root' : k),
    Date,
    Number,
    String
  };
  vm.createContext(ctx);
  vm.runInContext(helperCode, ctx);

  // Default time_desc
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['5', '1', '2', '3', '4']);
  // Multi-term AND + exclude + path match
  ctx.state.search = 'repo/src/auth -test *.ts';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['1']);
  // Reset search, test size & time
  ctx.state.search = '';
  ctx.state.sizeFilter = '10k_1m';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['5', '2']);
  ctx.state.sizeFilter = 'gt10m';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['4']);
  ctx.state.sizeFilter = 'all';
  ctx.state.timeFilter = '24h';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['5', '1']);
  ctx.state.timeFilter = '7d';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['5', '1', '2']);
  ctx.state.timeFilter = 'all';
  // Facet ext + folder + previewOnly
  ctx.state.extFilter = 'PNG';
  ctx.state.folderFilter = 'scratch';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['5']);
  ctx.state.extFilter = 'all';
  ctx.state.folderFilter = 'all';
  ctx.state.previewOnly = true;
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['1', '2']);
  ctx.state.previewOnly = false;
  // Numeric-aware name sort and size sort
  ctx.state.filter = 'image';
  ctx.state.sortMode = 'name_asc';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.name), ['shot-2.png', 'shot-10.png']);
  ctx.state.filter = 'all';
  ctx.state.sortMode = 'size_desc';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['4', '3', '5', '2', '1']);
  assert.equal(ctx.activeFilterCount(true, true), 0);
  ctx.state.extFilter = 'TS';
  ctx.state.search = 'auth';
  assert.equal(ctx.activeFilterCount(true, true), 2);
  assert.equal(ctx.activeFilterCount(false, false), 1);
  // English folder label localization and search matching for conv root
  ctx.state.lang = 'en';
  assert.equal(ctx.folderLabel('会话根目录'), 'Conv root');
  assert.equal(ctx.folderLabel('scratch'), 'scratch');
  ctx.state.extFilter = 'all';
  ctx.state.search = 'conv root';
  assert.deepEqual(Array.from(ctx.filteredItems(), x => x.id), ['4']);
  ctx.state.search = '';

  // Regression: dynamic media/other auto-reset runs before shownCount in updateFilterChrome
  const updStart = script.indexOf('function updateFilterChrome()');
  const updBody = script.slice(updStart, updStart + 500);
  assert.ok(updBody.indexOf('hasMediaAny') > 0 && updBody.indexOf('hasMediaAny') < updBody.indexOf('shownCount'));

  // Regression: isEditableTarget ignores contenteditable editors and descendants
  const editStart = script.indexOf('function isEditableTarget(');
  const editEnd = script.indexOf('const onKeyDown =', editStart);
  assert.ok(editStart > 0 && editEnd > editStart);
  vm.runInContext(script.slice(editStart, editEnd), ctx);
  assert.equal(ctx.isEditableTarget({ tagName: 'INPUT' }), true);
  assert.equal(ctx.isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(ctx.isEditableTarget({ tagName: 'SPAN', closest: sel => (sel === '[contenteditable="true"]' ? {} : null) }), true);
  assert.equal(ctx.isEditableTarget({ tagName: 'BUTTON', isContentEditable: false, closest: () => null }), false);
});

test('aux pane inline filters handle search, facets, time, size, previewable, sort, and reset ordering', () => {
  const mainSrc = readFileSync(new URL('../sidecars/chat_images/main.mjs', import.meta.url), 'utf8');
  const scriptMatch = mainSrc.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  const code = scriptMatch[1].replace('${cfg}', '{}').replace(/\\\\/g, '\\');
  const fnStart = code.indexOf('function folderLabel(');
  const fnEnd = code.indexOf('function kindLabel(', fnStart);
  const s = code.indexOf('function parseSearchQuery(');
  const e = code.indexOf('function updateFilterChrome(');
  const editStart = code.indexOf('function isEditableTarget(');
  const editEnd = code.indexOf("document.addEventListener('keydown'", editStart);
  assert.ok(fnStart > 0 && fnEnd > fnStart && s > 0 && e > s && editStart > 0 && editEnd > editStart);

  const now = Date.now();
  const ctx = {
    curLang: 'en',
    tr: k => (k === 'convRoot' ? 'Conv root' : k),
    curItems: [
      { id: '1', name: 'a.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: '.../src', relPath: '', displayPath: 'C:/p/src/a.ts', previewable: true, size: 2048, mtimeMs: now - 1000, sortTimeMs: now - 1000 },
      { id: '2', name: 'a.test.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: '.../src', relPath: '', displayPath: 'C:/p/src/a.test.ts', previewable: true, size: 50000, mtimeMs: now - 10 * 86400000, sortTimeMs: now - 10 * 86400000 },
      { id: '3', name: 'root.apk', ext: 'APK', kind: 'package', source: 'artifact', folderHint: '会话根目录', relPath: 'root.apk', displayPath: 'C:/b/root.apk', previewable: false, size: 2 * 1048576, mtimeMs: now - 2000, sortTimeMs: now - 2000 }
    ],
    curSearch: 'p/src -test *.ts',
    curSource: 'all', curFilter: 'all', curExt: 'all', curFolder: 'all', curTime: 'all', curSize: 'all', previewOnly: false, sortMode: 'time_desc',
    Date, Number, String
  };
  vm.createContext(ctx);
  vm.runInContext(code.slice(fnStart, fnEnd) + '\n' + code.slice(s, e) + '\n' + code.slice(editStart, editEnd), ctx);

  assert.deepEqual(Array.from(ctx.getFiltered(), x => x.id), ['1']);
  ctx.curSearch = 'conv root';
  assert.deepEqual(Array.from(ctx.getFiltered(), x => x.id), ['3']);
  ctx.curSearch = '';
  ctx.curSize = '10k_1m';
  assert.deepEqual(Array.from(ctx.getFiltered(), x => x.id), ['2']);
  ctx.curSize = '1m_10m';
  assert.deepEqual(Array.from(ctx.getFiltered(), x => x.id), ['3']);
  ctx.curSize = 'all';
  ctx.curTime = '7d';
  assert.deepEqual(Array.from(ctx.getFiltered(), x => x.id), ['1', '3']);
  ctx.curTime = 'all';
  ctx.previewOnly = true;
  assert.deepEqual(Array.from(ctx.getFiltered(), x => x.id), ['1', '2']);
  ctx.previewOnly = false;
  ctx.sortMode = 'name_asc';
  assert.deepEqual(Array.from(ctx.getFiltered(), x => x.id), ['2', '1', '3']);
  ctx.sortMode = 'size_desc';
  assert.deepEqual(Array.from(ctx.getFiltered(), x => x.id), ['3', '2', '1']);
  assert.equal(ctx.isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(ctx.isEditableTarget({ tagName: 'DIV', closest: () => null }), false);

  const updBody = code.slice(e, e + 420);
  assert.ok(updBody.indexOf('hasMediaAny') > 0 && updBody.indexOf('hasMediaAny') < updBody.indexOf('shownCount'));
});

test('modal openers enforce mutual exclusion in floating drawer and aux pane', () => {
  const script = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: '1.2.3' });
  const mediaStart = script.indexOf('function openMediaModal(item)');
  const mediaHead = script.slice(mediaStart, mediaStart + 180);
  assert.ok(mediaHead.includes('closeLightbox();') && mediaHead.includes('closePreview();'));
  const pvStart = script.indexOf('async function openCodePreview(item)');
  const pvHead = script.slice(pvStart, pvStart + 180);
  assert.ok(pvHead.includes('closeLightbox();') && pvHead.includes('closeMedia();'));
  const lbStart = script.indexOf('function openLightbox(item)');
  const lbHead = script.slice(lbStart, lbStart + 260);
  assert.ok(lbHead.includes('closePreview();') && lbHead.includes('closeMedia();'));

  const mainSrc = readFileSync(new URL('../sidecars/chat_images/main.mjs', import.meta.url), 'utf8');
  assert.ok(mainSrc.includes('function openMediaModal(item) {\n  closeModals();') || mainSrc.includes('function openMediaModal(item) {\r\n  closeModals();'));
  assert.ok(mainSrc.includes('async function openPreview(item) {\n  closeModals();') || mainSrc.includes('async function openPreview(item) {\r\n  closeModals();'));
});

test('scanTextForLinks rejects URL scheme tails and extracts valid Windows/POSIX paths', () => {
  const found = [];
  const sample = [
    'visit https://example.com/demo.mp4 and http://127.0.0.1:8080/a.js',
    'custom x://bucket/file.zip fooC:\\bad\\path.png',
    'real C:\\proj\\app.apk and C:/proj/clip.mp4 and Paths:C:\\proj\\Dockerfile',
    'posix /tmp/demo/subs.srt and /opt/app/Makefile'
  ].join('\n');
  scanTextForLinks(sample, raw => found.push(raw));
  assert.equal(found.some(x => x.includes('example.com')), false);
  assert.equal(found.some(x => x.startsWith('s://') || x.startsWith('p://') || x.startsWith('x://')), false);
  assert.equal(found.some(x => x.includes('bad\\path.png')), false);
  assert.ok(found.includes('C:\\proj\\app.apk'));
  assert.ok(found.includes('C:/proj/clip.mp4'));
  assert.ok(found.includes('C:\\proj\\Dockerfile'));
  assert.ok(found.includes('/tmp/demo/subs.srt'));
  assert.ok(found.includes('/opt/app/Makefile'));
});

test('/api/file serves HTTP Range 206/416, MIME types, sandbox headers, and enforces token/origin', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-http-'));
  const prevAppData = process.env.ANTIGRAVITY_APP_DATA_DIR;
  const cid = 'conv-range-12345678';
  const brain = join(root, 'brain', cid);
  mkdirSync(brain, { recursive: true });
  const mp4Bytes = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  const mp3Bytes = Buffer.from('ID3-sample-audio-bytes');
  writeFileSync(join(brain, 'demo.mp4'), mp4Bytes);
  writeFileSync(join(brain, 'clip.mp3'), mp3Bytes);
  writeFileSync(join(brain, 'empty.mp4'), Buffer.alloc(0));

  process.env.ANTIGRAVITY_APP_DATA_DIR = root;
  const token = 'test-token-range-check';
  const { server, port } = await startLocalApiServer(() => null, { token });
  const base = `http://127.0.0.1:${port}`;
  try {
    // Auth & origin checks
    assert.equal((await fetch(`${base}/api/file?cid=${cid}&rel=demo.mp4&token=wrong`)).status, 401);
    assert.equal((await fetch(`${base}/api/file?cid=${cid}&rel=demo.mp4&token=${token}`, { headers: { Origin: 'https://evil.example' } })).status, 403);

    // Full 200 read with security headers
    const r200 = await fetch(`${base}/api/file?cid=${cid}&rel=demo.mp4&token=${token}`);
    assert.equal(r200.status, 200);
    assert.equal(r200.headers.get('content-type'), 'video/mp4');
    assert.equal(r200.headers.get('accept-ranges'), 'bytes');
    assert.equal(r200.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r200.headers.get('content-security-policy') || '', /sandbox/);
    assert.deepEqual(Buffer.from(await r200.arrayBuffer()), mp4Bytes);

    // Slice 206
    const rSlice = await fetch(`${base}/api/file?cid=${cid}&rel=demo.mp4&token=${token}`, { headers: { Range: 'bytes=0-9' } });
    assert.equal(rSlice.status, 206);
    assert.equal(rSlice.headers.get('content-range'), `bytes 0-9/${mp4Bytes.length}`);
    assert.equal(rSlice.headers.get('content-length'), '10');
    assert.equal(await rSlice.text(), '0123456789');

    // Open-ended 206
    const rOpen = await fetch(`${base}/api/file?cid=${cid}&rel=demo.mp4&token=${token}`, { headers: { Range: 'bytes=10-' } });
    assert.equal(rOpen.status, 206);
    assert.equal(rOpen.headers.get('content-range'), `bytes 10-${mp4Bytes.length - 1}/${mp4Bytes.length}`);
    assert.equal(await rOpen.text(), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');

    // Suffix 206 on mp3
    const rSuf = await fetch(`${base}/api/file?cid=${cid}&rel=clip.mp3&token=${token}`, { headers: { Range: 'bytes=-5' } });
    assert.equal(rSuf.status, 206);
    assert.equal(rSuf.headers.get('content-type'), 'audio/mpeg');
    assert.equal(await rSuf.text(), 'bytes');

    // 416 out-of-bounds, malformed, and empty file
    const rOob = await fetch(`${base}/api/file?cid=${cid}&rel=demo.mp4&token=${token}`, { headers: { Range: 'bytes=9999-' } });
    assert.equal(rOob.status, 416);
    assert.equal(rOob.headers.get('content-range'), `bytes */${mp4Bytes.length}`);
    assert.equal((await fetch(`${base}/api/file?cid=${cid}&rel=demo.mp4&token=${token}`, { headers: { Range: 'bytes=abc-def' } })).status, 416);
    assert.equal((await fetch(`${base}/api/file?cid=${cid}&rel=empty.mp4&token=${token}`, { headers: { Range: 'bytes=0-0' } })).status, 416);
  } finally {
    await new Promise(res => server.close(res));
    if (prevAppData === undefined) delete process.env.ANTIGRAVITY_APP_DATA_DIR;
    else process.env.ANTIGRAVITY_APP_DATA_DIR = prevAppData;
    rmSync(root, { recursive: true, force: true });
  }
});

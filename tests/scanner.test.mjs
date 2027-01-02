import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderAuxPaneHtml } from '../sidecars/chat_images/lib/aux-html.mjs';
import { buildMountProbeScript, isChatTargetUrl } from '../sidecars/chat_images/lib/cdp.mjs';
import {
  activeFilterCount,
  buildSharedUiScript,
  computeFacetStats,
  filterItemsList,
  flipSortMode,
  folderLabel,
  formatPathsText,
  isEditableTarget,
  PLUGIN_VERSION,
  populateFacetCounts,
  readSortStorage,
  SHARED_I18N,
  SORT_MODE_KEY,
  sortItemsList
} from '../sidecars/chat_images/lib/shared-ui.mjs';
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
  const script = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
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

test('version single source of truth matches plugin.json across entrypoints', () => {
  const manifest = JSON.parse(readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));
  assert.equal(PLUGIN_VERSION, manifest.version);
  assert.doesNotThrow(() => new Function(buildSharedUiScript()));
});

test('aux pane inline script is syntactically valid and free of innerHTML/eval', () => {
  const html = renderAuxPaneHtml({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'aux pane script tag not found');
  assert.doesNotThrow(() => new Function(scriptMatch[1]));
  assert.equal(/\.innerHTML\s*=|\beval\s*\(/.test(scriptMatch[1]), false);

  const injectScript = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  assert.equal(/\.innerHTML\s*=|\beval\s*\(/.test(injectScript), false);
});

test('shared UI filter, sort, localization, and editable-target helpers behave accurately', () => {
  const now = Date.now();
  const sampleItems = [
    { id: '1', name: 'authService.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: '.../src/auth', relPath: '', displayPath: 'C:/repo/src/auth/authService.ts', previewable: true, size: 4096, mtimeMs: now - 3600000, sortTimeMs: now - 3600000 },
    { id: '2', name: 'auth.test.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: '.../src/auth', relPath: '', displayPath: 'C:/repo/src/auth/auth.test.ts', previewable: true, size: 20480, mtimeMs: now - 2 * 86400000, sortTimeMs: now - 2 * 86400000 },
    { id: '3', name: 'shot-2.png', ext: 'PNG', kind: 'image', source: 'upload', folderHint: '.user_uploaded', relPath: '.user_uploaded/shot-2.png', displayPath: 'C:/brain/c1/.user_uploaded/shot-2.png', previewable: false, size: 2 * 1048576, mtimeMs: now - 10 * 86400000, sortTimeMs: now - 10 * 86400000 },
    { id: '4', name: 'app.apk', ext: 'APK', kind: 'package', source: 'artifact', folderHint: '会话根目录', relPath: 'app.apk', displayPath: 'C:/brain/c1/app.apk', previewable: false, size: 15 * 1048576, mtimeMs: now - 40 * 86400000, sortTimeMs: now - 40 * 86400000 },
    { id: '5', name: 'shot-10.png', ext: 'PNG', kind: 'image', source: 'scratch', folderHint: 'scratch', relPath: 'scratch/shot-10.png', displayPath: 'C:/brain/c1/scratch/shot-10.png', previewable: false, size: 51200, mtimeMs: now - 1800000, sortTimeMs: now - 1800000 }
  ];
  const base = {
    lang: 'zh',
    search: '',
    filter: 'all',
    sourceFilter: 'all',
    extFilter: 'all',
    folderFilter: '',
    timeFilter: 'all',
    sizeFilter: 'all',
    previewOnly: false,
    sortMode: 'time_desc'
  };
  const run = (patch = {}) => {
    const c = { ...base, ...patch };
    return sortItemsList(filterItemsList(sampleItems, c, '', SHARED_I18N.en.convRoot), c.sortMode);
  };

  assert.deepEqual(run().map(x => x.id), ['5', '1', '2', '3', '4']);
  assert.deepEqual(run({ search: 'repo/src/auth -test *.ts' }).map(x => x.id), ['1']);
  assert.deepEqual(run({ sizeFilter: '10k_1m' }).map(x => x.id), ['5', '2']);
  assert.deepEqual(run({ sizeFilter: 'gt10m' }).map(x => x.id), ['4']);
  assert.deepEqual(run({ timeFilter: '24h' }).map(x => x.id), ['5', '1']);
  assert.deepEqual(run({ timeFilter: '7d' }).map(x => x.id), ['5', '1', '2']);
  assert.deepEqual(run({ extFilter: 'PNG', folderFilter: 'scratch' }).map(x => x.id), ['5']);
  assert.deepEqual(run({ previewOnly: true }).map(x => x.id), ['1', '2']);
  assert.deepEqual(run({ filter: 'image', sortMode: 'name_asc' }).map(x => x.name), ['shot-2.png', 'shot-10.png']);
  assert.deepEqual(run({ sortMode: 'size_desc' }).map(x => x.id), ['4', '3', '5', '2', '1']);
  assert.equal(flipSortMode('size_desc'), 'size_asc');
  assert.equal(activeFilterCount(base, true, true), 0);
  assert.equal(activeFilterCount({ ...base, extFilter: 'TS', search: 'auth' }, true, true), 2);
  assert.equal(activeFilterCount({ ...base, extFilter: 'TS', search: 'auth' }, false, false), 1);

  assert.equal(folderLabel('会话根目录', 'en', SHARED_I18N.en.convRoot), 'Conv root');
  assert.equal(folderLabel('scratch', 'en', SHARED_I18N.en.convRoot), 'scratch');
  assert.deepEqual(run({ lang: 'en', search: 'conv root' }).map(x => x.id), ['4']);

  assert.equal(isEditableTarget({ tagName: 'INPUT' }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableTarget({ tagName: 'SPAN', closest: sel => (sel === '[contenteditable="true"]' ? {} : null) }), true);
  assert.equal(isEditableTarget({ tagName: 'BUTTON', isContentEditable: false, closest: () => null }), false);
});

test('both UI entrypoints reset media/other before shownCount and enforce modal mutual exclusion', () => {
  const script = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  const updUiStart = script.indexOf('function updateFilterChrome()');
  const updUiBody = script.slice(updUiStart, updUiStart + 650);
  assert.ok(updUiBody.indexOf('hasMediaAny') > 0 && updUiBody.indexOf('hasMediaAny') < updUiBody.indexOf('shownCount'));

  const mediaStart = script.indexOf('function openMediaModal(item)');
  const mediaHead = script.slice(mediaStart, mediaStart + 180);
  assert.ok(mediaHead.includes('closeLightbox();') && mediaHead.includes('closePreview();'));
  const pvStart = script.indexOf('async function openCodePreview(item)');
  const pvHead = script.slice(pvStart, pvStart + 180);
  assert.ok(pvHead.includes('closeLightbox();') && pvHead.includes('closeMedia();'));
  const lbStart = script.indexOf('function openLightbox(item)');
  const lbHead = script.slice(lbStart, lbStart + 260);
  assert.ok(lbHead.includes('closePreview();') && lbHead.includes('closeMedia();'));

  const auxHtml = renderAuxPaneHtml({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  const updAuxStart = auxHtml.indexOf('function updateFilterChrome()');
  const updAuxBody = auxHtml.slice(updAuxStart, updAuxStart + 550);
  assert.ok(updAuxBody.indexOf('hasMediaAny') > 0 && updAuxBody.indexOf('hasMediaAny') < updAuxBody.indexOf('shownCount'));
  assert.ok(auxHtml.includes('function openMediaModal(item) {\n  closeModals();'));
  assert.ok(auxHtml.includes('async function openPreview(item) {\n  closeModals();'));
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

test('computeFacetStats matches single-filter passes and keeps search haystack non-enumerable', () => {
  const now = Date.now();
  const items = [
    { id: '1', name: 'a.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: 'src', relPath: '', displayPath: 'C:/p/src/a.ts', previewable: true, size: 512, mtimeMs: now - 1000, sortTimeMs: now - 1000 },
    { id: '2', name: 'b.md', ext: 'MD', kind: 'doc', source: 'artifact', folderHint: '会话根目录', relPath: 'b.md', displayPath: 'C:/b/b.md', previewable: true, size: 2048, mtimeMs: now - 2000, sortTimeMs: now - 2000 },
    { id: '3', name: 'c.png', ext: 'PNG', kind: 'image', source: 'upload', folderHint: '.user_uploaded', relPath: '.user_uploaded/c.png', displayPath: 'C:/b/.user_uploaded/c.png', previewable: false, size: 20480, mtimeMs: now - 3000, sortTimeMs: now - 3000 },
    { id: '4', name: 'd.ts', ext: 'TS', kind: 'code', source: 'scratch', folderHint: 'scratch', relPath: 'scratch/d.ts', displayPath: 'C:/b/scratch/d.ts', previewable: true, size: 1024, mtimeMs: now - 4000, sortTimeMs: now - 4000 }
  ];
  const criteria = {
    lang: 'en',
    search: '',
    filter: 'code',
    sourceFilter: 'ref',
    extFilter: 'TS',
    folderFilter: '',
    timeFilter: 'all',
    sizeFilter: 'all',
    previewOnly: false
  };
  const stats = computeFacetStats(items, criteria, SHARED_I18N.en.convRoot);
  assert.deepEqual(stats.shown.map(x => x.id), filterItemsList(items, criteria, '', SHARED_I18N.en.convRoot).map(x => x.id));
  assert.equal(stats.sourceCounts.get('ref'), 1);
  assert.equal(stats.sourceCounts.get('scratch'), 1);
  assert.equal(stats.extCounts.get('TS'), 1);
  assert.equal(stats.kindCounts.code, 1);
  assert.equal(stats.kindCounts.all, 1);
  assert.equal(stats.pvCount, 1);

  const byRoot = computeFacetStats(items, { ...criteria, filter: 'all', sourceFilter: 'all', extFilter: 'all', search: 'conv root' }, SHARED_I18N.en.convRoot);
  assert.deepEqual(byRoot.shown.map(x => x.id), ['2']);
  assert.equal(Object.keys(items[0]).includes('_hayEn'), false);
});

test('extractTranscriptData streams >16MB logs, appends incrementally, and recovers on truncate', () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-stream-'));
  try {
    const cid = 'conv-stream-12345678';
    const brain = join(root, 'brain', cid);
    const logs = join(brain, '.system_generated', 'logs');
    const ws = join(root, 'ws');
    mkdirSync(logs, { recursive: true });
    mkdirSync(ws, { recursive: true });
    const f1 = join(ws, 'first.ts');
    const f2 = join(ws, 'second.ts');
    const f3 = join(ws, 'after-trunc.ts');
    writeFileSync(f1, 'export const a = 1;');
    writeFileSync(f2, 'export const b = 2;');
    writeFileSync(f3, 'export const c = 3;');

    const logPath = join(logs, 'transcript.jsonl');
    const firstLine = JSON.stringify({
      type: 'USER_INPUT',
      created_at: '2026-12-26T01:00:00Z',
      content: `<USER_REQUEST>流式测试标题</USER_REQUEST> ${f1}`
    }) + '\n';
    const fillerLine = JSON.stringify({ type: 'PLANNER_RESPONSE', content: '中文填充'.repeat(1200) }) + '\n';
    // Exceed old 16MB hard cutoff while crossing 256KB UTF-8 chunk boundaries
    const padCount = Math.ceil((16 * 1024 * 1024 + 65536) / Buffer.byteLength(fillerLine, 'utf8'));
    writeFileSync(logPath, firstLine + fillerLine.repeat(padCount), 'utf8');

    const env = { ANTIGRAVITY_APP_DATA_DIR: root };
    assert.equal(extractConversationTitle(cid, { env }), '流式测试标题');
    let items = scanConversationResources(cid, { env, forceFresh: true });
    assert.ok(items.some(x => x.name === 'first.ts'));

    // Incremental append with a trailing line without newline first
    const secondObj = JSON.stringify({
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-26T02:00:00Z',
      tool_calls: [{ name: 'read', args: { Path: f2 } }]
    });
    writeFileSync(logPath, secondObj, { flag: 'a', encoding: 'utf8' });
    items = scanConversationResources(cid, { env, forceFresh: true });
    assert.ok(items.some(x => x.name === 'first.ts'));
    assert.ok(items.some(x => x.name === 'second.ts'));

    // Replace/truncate with a smaller file and verify cache resets cleanly
    const truncLine = JSON.stringify({
      type: 'USER_INPUT',
      created_at: '2026-12-26T03:00:00Z',
      content: `<USER_REQUEST>截断后标题</USER_REQUEST> ${f3}`
    }) + '\n';
    writeFileSync(logPath, truncLine, 'utf8');
    assert.equal(extractConversationTitle(cid, { env }), '截断后标题');
    items = scanConversationResources(cid, { env, forceFresh: true });
    assert.equal(items.some(x => x.name === 'first.ts'), false);
    assert.ok(items.some(x => x.name === 'after-trunc.ts'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('cdp uses lightweight mount probe before sending cached inject script and drawer reuses cache', () => {
  const cdpSrc = readFileSync(new URL('../sidecars/chat_images/lib/cdp.mjs', import.meta.url), 'utf8');
  assert.ok(cdpSrc.includes('cachedProbeScript'));
  assert.ok(cdpSrc.includes('cachedInjectScript'));
  assert.ok(cdpSrc.includes("if (probe === 'ok') continue;"));
  const probe = buildMountProbeScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  assert.ok(probe.length < 512);
  let ensured = 0;
  const runProbe = (win) => new Function('window', `return ${probe}`)(win);
  assert.equal(runProbe({}), 'need');
  assert.equal(runProbe({ __ptmodChatImagesState: { active: true, apiBase: 'http://127.0.0.1:12345', token: 'abc', version: '0.0.0' } }), 'need');
  assert.equal(runProbe({
    __ptmodChatImagesState: {
      active: true,
      apiBase: 'http://127.0.0.1:12345',
      token: 'abc',
      version: PLUGIN_VERSION,
      ensureMounted: () => { ensured += 1; }
    }
  }), 'ok');
  assert.equal(ensured, 1);

  const injectScript = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  assert.ok(injectScript.includes('async function fetchImages(forceRender = false, forceFresh = false)'));
  assert.ok(injectScript.includes('fetchImages(true, true)'));
  assert.ok(injectScript.includes("forceFresh ? '&fresh=1' : ''"));
  assert.ok(injectScript.includes('ptmod-ci-copyall'));
  const auxHtml = renderAuxPaneHtml({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  assert.ok(auxHtml.includes('id="copyAllBtn"'));
});

test('formatPathsText deduplicates entries and preserves displayPath -> relPath -> name fallback', () => {
  assert.equal(formatPathsText([]), '');
  assert.equal(formatPathsText([
    { displayPath: 'C:\\a\\one.ts', relPath: 'one.ts', name: 'one.ts' },
    { displayPath: 'C:\\a\\one.ts', relPath: 'dup.ts', name: 'dup.ts' },
    { displayPath: '', relPath: 'scratch/two.ps1', name: 'two.ps1' },
    { displayPath: '', relPath: '', name: 'dom-shot.png' },
    { displayPath: '   ', relPath: '', name: '' }
  ]), 'C:\\a\\one.ts\nscratch/two.ps1\ndom-shot.png');
  assert.ok(buildSharedUiScript().includes('function formatPathsText('));
});

test('readSafeTextPreview supports tail reads without split UTF-8 leading bytes', () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-tail-'));
  try {
    const f = join(root, 'big.log');
    writeFileSync(f, '头部中文abc尾', 'utf8');
    const full = readFileSync(f);
    // Cut right inside the multi-byte UTF-8 sequence for '文' or '尾'
    const tailRes = readSafeTextPreview(f, 5, { tail: true });
    assert.equal(tailRes.ok, true);
    assert.equal(tailRes.truncated, true);
    assert.equal(tailRes.tail, true);
    assert.equal(tailRes.text.includes('\uFFFD'), false);
    assert.ok(tailRes.text.endsWith('尾'));
    assert.ok(full.length > 5);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('/api/conversations supports limit/hasMore and /api/preview supports tail=1', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-ux-http-'));
  const prevAppData = process.env.ANTIGRAVITY_APP_DATA_DIR;
  const c1 = 'conv-ux-aaaa1111';
  const c2 = 'conv-ux-bbbb2222';
  const b1 = join(root, 'brain', c1);
  const b2 = join(root, 'brain', c2);
  mkdirSync(b1, { recursive: true });
  mkdirSync(b2, { recursive: true });
  const bigText = 'HEAD_MARKER\n' + 'A'.repeat(270 * 1024) + '\nTAIL_MARKER';
  writeFileSync(join(b1, 'big.log'), bigText, 'utf8');
  writeFileSync(join(b2, 'note.txt'), 'hello', 'utf8');

  process.env.ANTIGRAVITY_APP_DATA_DIR = root;
  const token = 'test-token-ux-check';
  const { server, port } = await startLocalApiServer(() => null, { token });
  const base = `http://127.0.0.1:${port}`;
  try {
    const r1 = await (await fetch(`${base}/api/conversations?limit=1&token=${token}`)).json();
    assert.equal(r1.ok, true);
    assert.equal(r1.conversations.length, 1);
    assert.equal(r1.hasMore, true);

    const r2 = await (await fetch(`${base}/api/conversations?limit=10&token=${token}`)).json();
    assert.equal(r2.conversations.length, 2);
    assert.equal(r2.hasMore, false);

    const pHead = await (await fetch(`${base}/api/preview?cid=${c1}&id=big.log&token=${token}`)).json();
    assert.equal(pHead.ok, true);
    assert.equal(pHead.truncated, true);
    assert.equal(pHead.tail, false);
    assert.ok(pHead.text.startsWith('HEAD_MARKER'));

    const pTail = await (await fetch(`${base}/api/preview?cid=${c1}&id=big.log&tail=1&token=${token}`)).json();
    assert.equal(pTail.ok, true);
    assert.equal(pTail.truncated, true);
    assert.equal(pTail.tail, true);
    assert.ok(pTail.text.endsWith('TAIL_MARKER'));
  } finally {
    await new Promise(res => server.close(res));
    if (prevAppData === undefined) delete process.env.ANTIGRAVITY_APP_DATA_DIR;
    else process.env.ANTIGRAVITY_APP_DATA_DIR = prevAppData;
    rmSync(root, { recursive: true, force: true });
  }
});

test('v1.2.7 UX controls persist sortMode, support media speed/keys, image fallback, and CI uses checkout@v7', () => {
  const prevLs = globalThis.localStorage;
  try {
    globalThis.localStorage = { getItem: () => 'size_desc' };
    assert.equal(readSortStorage(SORT_MODE_KEY), 'size_desc');
    globalThis.localStorage = { getItem: () => 'invalid_mode' };
    assert.equal(readSortStorage(SORT_MODE_KEY), 'time_desc');
  } finally {
    if (prevLs === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLs;
  }

  const injectScript = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  assert.ok(injectScript.includes('readSortStorage(SORT_MODE_KEY)'));
  assert.ok(injectScript.includes('ptmod-ci-lb-speed'));
  assert.ok(injectScript.includes('ptmod-ci-img-err'));
  assert.ok(injectScript.includes('&tail=1'));

  const auxHtml = renderAuxPaneHtml({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: PLUGIN_VERSION });
  assert.ok(auxHtml.includes('id="convSearchInp"'));
  assert.ok(auxHtml.includes('id="convMoreBtn"'));
  assert.ok(auxHtml.includes('readSortStorage(SORT_KEY)'));
  assert.ok(auxHtml.includes('lb-speed'));
  assert.ok(auxHtml.includes('img-err'));
  assert.ok(auxHtml.includes('&tail=1'));

  const wf = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
  assert.ok(wf.includes('uses: actions/checkout@v7'));
  assert.equal(wf.includes('uses: actions/checkout@v4'), false);
});

test('v1.2.8 blocks secret .env files while allowing safe templates', () => {
  const root = mkdtempSync(join(tmpdir(), 'ptmod-ci-env-'));
  try {
    const cid = 'conv-env-11223344';
    const brain = join(root, 'brain', cid);
    const logs = join(brain, '.system_generated', 'logs');
    const ws = join(root, 'ws');
    mkdirSync(join(brain, '.user_uploaded'), { recursive: true });
    mkdirSync(join(brain, 'scratch'), { recursive: true });
    mkdirSync(logs, { recursive: true });
    mkdirSync(ws, { recursive: true });

    writeFileSync(join(brain, '.user_uploaded', '.env'), 'SECRET=1');
    writeFileSync(join(brain, 'scratch', '.env.local'), 'SECRET=2');
    writeFileSync(join(brain, '.env.production'), 'SECRET=3');
    writeFileSync(join(brain, '.env.example'), 'PORT=3000');
    writeFileSync(join(ws, '.env'), 'SECRET=4');
    writeFileSync(join(ws, '.env.staging'), 'SECRET=5');
    writeFileSync(join(ws, '.env.sample'), 'TOKEN=');
    writeFileSync(join(ws, '.gitignore'), 'node_modules/');

    const logLine = JSON.stringify({
      type: 'PLANNER_RESPONSE',
      created_at: '2027-01-02T01:00:00Z',
      tool_calls: [{
        name: 'batch',
        args: { paths: [join(ws, '.env'), join(ws, '.env.staging'), join(ws, '.env.sample'), join(ws, '.gitignore')] }
      }]
    });
    writeFileSync(join(logs, 'transcript.jsonl'), logLine, 'utf8');

    const env = { ANTIGRAVITY_APP_DATA_DIR: root };
    const names = scanConversationResources(cid, { env, forceFresh: true }).map(x => x.name).sort();
    assert.deepEqual(names, ['.env.example', '.env.sample', '.gitignore']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('v1.2.8 folderFilter empty sentinel isolates literal "all" folder and installers clean destination', () => {
  const now = Date.now();
  const items = [
    { id: '1', name: 'a.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: 'all', relPath: '', displayPath: 'C:/p/all/a.ts', previewable: true, size: 100, mtimeMs: now, sortTimeMs: now },
    { id: '2', name: 'b.ts', ext: 'TS', kind: 'code', source: 'ref', folderHint: 'src', relPath: '', displayPath: 'C:/p/src/b.ts', previewable: true, size: 100, mtimeMs: now, sortTimeMs: now }
  ];
  const base = { lang: 'en', search: '', filter: 'all', sourceFilter: 'all', extFilter: 'all', folderFilter: '', timeFilter: 'all', sizeFilter: 'all', previewOnly: false };
  assert.equal(activeFilterCount(base, true, true), 0);
  assert.equal(filterItemsList(items, base, '', 'Conv root').length, 2);
  const onlyAllDir = { ...base, folderFilter: 'all' };
  assert.equal(activeFilterCount(onlyAllDir, true, true), 1);
  assert.deepEqual(filterItemsList(items, onlyAllDir, '', 'Conv root').map(x => x.id), ['1']);
  assert.deepEqual(computeFacetStats(items, onlyAllDir, 'Conv root').shown.map(x => x.id), ['1']);

  const prevDoc = globalThis.document;
  try {
    const children = [];
    globalThis.document = { createElement: () => ({ value: '', textContent: '' }) };
    const sel = { value: 'unset', replaceChildren: () => { children.length = 0; }, appendChild: el => { children.push(el); } };
    populateFacetCounts(sel, 'All folders', new Map([['all', 1], ['src', 1]]), v => v, '', '');
    assert.equal(children[0].value, '');
    assert.equal(children[0].textContent, 'All folders');
    assert.equal(children.some(o => o.value === 'all' && o.textContent === 'all (1)'), true);
    assert.equal(sel.value, '');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }

  const ps1 = readFileSync(new URL('../install.ps1', import.meta.url), 'utf8');
  assert.ok(ps1.includes('Remove-Item -LiteralPath $_.FullName -Force'));
  assert.equal(ps1.includes('Remove-Item -LiteralPath $dst -Recurse -Force'), false);
  const sh = readFileSync(new URL('../install.sh', import.meta.url), 'utf8');
  assert.ok(sh.includes('rm -rf "${TARGET_DIR:?}/${item}"'));
});

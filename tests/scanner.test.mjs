import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isChatTargetUrl } from '../sidecars/chat_images/lib/cdp.mjs';
import { buildInjectScript } from '../sidecars/chat_images/lib/ui-inject.mjs';
import {
  classifyResourceKind,
  extractConversationTitle,
  isValidCid,
  listRecentImageConversations,
  readSafeTextPreview,
  resolveSafeImageFile,
  scanConversationResources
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
  const script = buildInjectScript({ apiBase: 'http://127.0.0.1:12345', token: 'abc', version: '1.2.1' });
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

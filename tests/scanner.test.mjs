import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  classifyResourceKind,
  isValidCid,
  readSafeTextPreview,
  resolveSafeImageFile,
  scanConversationResources
} from '../sidecars/chat_images/lib/scanner.mjs';

test('classifyResourceKind categorizes image, package, code, doc, other', () => {
  assert.equal(classifyResourceKind('shot.png'), 'image');
  assert.equal(classifyResourceKind('setup.exe'), 'package');
  assert.equal(classifyResourceKind('app.apk'), 'package');
  assert.equal(classifyResourceKind('bundle.zip'), 'package');
  assert.equal(classifyResourceKind('main.mjs'), 'code');
  assert.equal(classifyResourceKind('install.ps1'), 'code');
  assert.equal(classifyResourceKind('README.md'), 'doc');
  assert.equal(classifyResourceKind('backup.bin'), 'other');
});

test('isValidCid rejects traversal and malformed ids', () => {
  assert.equal(isValidCid('3f070c07-29cb-43d8-88a4-bf2ccec1bd4f'), true);
  assert.equal(isValidCid('../../config'), false);
  assert.equal(isValidCid('abc'), false);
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

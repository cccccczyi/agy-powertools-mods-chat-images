import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLocalTitles } from '../sidecars/chat_images/lib/local-titles.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-titles-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const annotations = join(dir, 'annotations');
  mkdirSync(annotations);
  const write = (id, value) => writeFileSync(join(annotations, id + '.pbtxt'), value);
  return { dir, annotations, write, dbPath: join(dir, 'conversation_summaries.db') };
}

test('annotations use only top-level titles with UTF-8, protobuf escapes and comments', t => {
  const { dir, write } = fixture(t);
  write('test-001', '# title: "wrong"\nmeta { title: "nested" text: "}" } title:"文档 \\"目录\\"\\\\路径"');
  write('test-002', "meta:<title:'nested'> title: '\\344\\270\\255\\xe6\\x96\\x87\\n\\u6587\\U0001F4BE'");
  write('test-003', 'title:"unrequested"');
  assert.deepEqual(readLocalTitles(dir, ['test-001', 'test-002']), new Map([
    ['test-001', '文档 "目录"\\路径'], ['test-002', '中文 文💾']
  ]));
});

test('bad and oversized files, invalid IDs and unavailable databases do not leak values', t => {
  const { dir, write, dbPath } = fixture(t);
  write('test-001', 'meta { title:"nested" }');
  write('test-002', 'title: "unterminated');
  write('test-003', 'title:"\\777"');
  write('test-004', 'title:"too large"' + ' '.repeat(65536));
  write('test-005', Buffer.from([255, 0]));
  write('test-006', 'title:"ok"');
  write('bad', 'title:"bad"');
  writeFileSync(join(dir, 'outside.pbtxt'), 'title:"outside"');
  writeFileSync(dbPath, 'not a database');
  assert.deepEqual(readLocalTitles(dir, [
    'test-001', 'test-002', 'test-003', 'test-004', 'test-005', 'test-006', 'bad', '../outside', null
  ]), new Map([['test-006', 'ok']]));
  assert.equal(readLocalTitles(join(dir, 'absent'), ['test-001']).size, 0);
});

test('symbolic links are skipped for both annotations and their containing directory', { skip: process.platform === 'win32' }, t => {
  const { dir, annotations, write } = fixture(t);
  write('test-001', 'title:"linked"');
  symlinkSync(join(annotations, 'test-001.pbtxt'), join(annotations, 'test-002.pbtxt'));
  assert.equal(readLocalTitles(dir, ['test-002']).size, 0);
  const alt = join(dir, 'alt');
  mkdirSync(alt);
  symlinkSync(annotations, join(alt, 'annotations'));
  assert.equal(readLocalTitles(alt, ['test-001']).size, 0);
});

test('read-only SQLite fallback uses title only, respects annotations and requested IDs', t => {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12) || (major === 23 && minor < 3)) return t.skip('no readOnly support');
  const sqlite = process.getBuiltinModule?.('node:sqlite');
  if (!sqlite) return t.skip('node:sqlite unavailable');
  const { dir, write, dbPath } = fixture(t);
  write('test-001', 'title:"重命名"');
  const db = new sqlite.DatabaseSync(dbPath);
  try {
    db.exec("CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY, title TEXT, preview TEXT)");
    db.exec("INSERT INTO conversation_summaries VALUES ('test-001','old',''), ('test-002','真实名称',''), ('test-003','','first prompt'), ('test-004','excluded','')");
  } finally {
    db.close();
  }
  const before = readFileSync(dbPath);
  assert.deepEqual(readLocalTitles(dir, new Set(['test-001', 'test-002', 'test-003'])), new Map([
    ['test-001', '重命名'], ['test-002', '真实名称']
  ]));
  assert.deepEqual(readFileSync(dbPath), before);
});

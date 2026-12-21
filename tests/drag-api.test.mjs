import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { registerAuxPane } from '../sidecars/chat_images/lib/aux-pane.mjs';
import { composerPathToFileUri, createDragFiles } from '../sidecars/chat_images/lib/drag-files.mjs';
import { startLocalApiServer } from '../sidecars/chat_images/main.mjs';

test('composer file URIs preserve UNC hosts and escape each path segment exactly once', () => {
  assert.equal(composerPathToFileUri('C:\\Docs\\图 #%.txt'), 'file:///c%3A/Docs/%E5%9B%BE%20%23%25.txt');
  assert.equal(composerPathToFileUri('D:/a+b.pdf'), 'file:///d%3A/a%2Bb.pdf');
  assert.equal(composerPathToFileUri('\\\\server\\share\\a b.pdf'), 'file://server/share/a%20b.pdf');
  assert.equal(composerPathToFileUri('/tmp/图 #%25.txt'), 'file:///tmp/%E5%9B%BE%20%23%2525.txt');
});

const cid = 'conv-drag-1234';
const name = '图 #%.csv';
const item = { cid, id: '.user_uploaded/' + name };

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ptmod-drag-')));
  const prev = process.env.ANTIGRAVITY_APP_DATA_DIR;
  process.env.ANTIGRAVITY_APP_DATA_DIR = root;
  t.after(() => {
    if (prev === undefined) delete process.env.ANTIGRAVITY_APP_DATA_DIR;
    else process.env.ANTIGRAVITY_APP_DATA_DIR = prev;
    rmSync(root, { recursive: true, force: true });
  });
  const dir = join(root, 'brain', cid);
  mkdirSync(join(dir, '.user_uploaded'), { recursive: true });
  const path = join(dir, item.id);
  writeFileSync(path, '1,2');
  return { root, dir, path };
}

test('drag tickets expire at 45 seconds, evict oldest entries and are scoped to one server', t => {
  fixture(t);
  const files = createDragFiles();
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const first = files.start(item);
  const second = files.start(item);
  assert.equal(createDragFiles().resolve({ ticket: first }), null);
  now += 44_999;
  assert.equal(files.resolve({ ticket: first }).name, name);
  now += 1;
  assert.equal(files.resolve({ ticket: second }), null);
  const tickets = Array.from({ length: 65 }, () => files.start(item));
  assert.equal(files.resolve({ ticket: tickets[0] }), null);
  assert.equal(files.resolve({ ticket: tickets.at(-1) }).name, name);
});

async function api(t) {
  const token = 'drag-local-test';
  const { server, port } = await startLocalApiServer(() => null, { token });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const apiBase = 'http://127.0.0.1:' + port;
  const post = (route, data, auth = token, origin = apiBase) => fetch(apiBase + '/api/' + route + '?token=' + auth, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  return { post, apiBase, token };
}

test('only scanned IDs qualify, and the pane can issue but cannot redeem a ticket', async t => {
  const { root, path } = fixture(t);
  const { post, apiBase, token } = await api(t);
  const outside = join(root, 'outside.csv');
  writeFileSync(outside, 'private');
  for (const route of ['drag-start', 'drag-file']) {
    assert.equal((await post(route, item, 'wrong')).status, 401);
    assert.equal((await post(route, item, token, 'https://example.com')).status, 403);
    for (const data of [{ cid, id: path }, { cid, id: outside }, { cid, id: '../../outside.csv' },
      { cid, displayPath: path }, { cid: 'other-conversation', id: item.id }]) {
      assert.equal((await post(route, data)).status, 404);
    }
  }
  const routes = new Map();
  registerAuxPane({
    page: (path, fn) => routes.set(path, fn),
    api: (path, fn, method) => routes.set(method + ' ' + path, fn)
  }, { Response, apiBase, token, version: 'test' });
  const wallKey = (await routes.get('/')().text()).match(/data-key="([a-f0-9]+)"/)[1];
  assert.equal(routes.has('POST /api/drag-file'), false);
  const start = routes.get('POST /api/drag-start');
  assert.equal((await start(item)).status, 401);
  const result = await (await start({ ...item, wallKey })).json();
  assert.match(result.ticket, /^[0-9a-f]{48}$/);
  assert.deepEqual(result, { ok: true, ticket: result.ticket });
  const expected = { ok: true, file: { path, name, size: 3, uri: composerPathToFileUri(path) } };
  assert.deepEqual(await (await post('drag-file', item)).json(), expected);
  const ticket = { ticket: result.ticket };
  assert.deepEqual(await (await post('drag-file', ticket)).json(), expected);
  assert.equal((await post('drag-file', ticket)).status, 404);
  assert.equal((await post('drag-file', { ...item, ticket: 'invalid' })).status, 404);

  const pending = await (await post('drag-start', item)).json();
  unlinkSync(path);
  assert.equal((await post('drag-file', { ticket: pending.ticket })).status, 404);
  writeFileSync(path, 'new');
  assert.equal((await post('drag-file', { ticket: pending.ticket })).status, 404);
});

test('redeeming a transcript reference rechecks membership and rejects substituted symlinks', async t => {
  const { root, dir, path } = fixture(t);
  const { post } = await api(t);
  const ref = join(root, 'source.csv');
  writeFileSync(ref, '1');
  const logs = join(dir, '.system_generated', 'logs');
  mkdirSync(logs, { recursive: true });
  const transcript = join(logs, 'transcript.jsonl');
  const line = JSON.stringify({ type: 'PLANNER_RESPONSE', tool_calls: [{ args: { paths: [ref] } }] });
  writeFileSync(transcript, line);
  const source = { cid, id: process.platform === 'win32' ? ref.toLowerCase() : ref };
  const result = await (await post('drag-file', source)).json();
  assert.equal(result.file.path, ref);
  const { ticket } = await (await post('drag-start', source)).json();
  const pending = await (await post('drag-start', source)).json();
  unlinkSync(transcript);
  assert.equal((await post('drag-file', { ticket })).status, 404);
  writeFileSync(transcript, line);
  assert.equal((await post('drag-file', source)).status, 200);
  unlinkSync(ref);
  try { symlinkSync(path, ref, 'file'); }
  catch (err) {
    if (err.code !== 'EPERM') throw err;
    return t.diagnostic('Creating symlinks requires additional permissions');
  }
  assert.equal((await post('drag-file', { ticket: pending.ticket })).status, 404);
  assert.equal((await post('drag-start', source)).status, 404);
});

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, unlinkSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpInjector, readDebugPort } from './lib/cdp.mjs';
import {
  getAppDataDir,
  getMimeType,
  isValidCid,
  listRecentImageConversations,
  readSafeTextPreview,
  resolveAuthorizedResource,
  resolveSafeImageFile,
  revealFileInManager,
  scanConversationResources
} from './lib/scanner.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(getAppDataDir(), 'plugin_data', 'agy-powertools-mods-chat-images');
const PID_FILE = join(DATA_DIR, 'sidecar.pid');
const IS_MANAGED_SIDECAR = Boolean(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT);
const VERSION = JSON.parse(readFileSync(new URL('../../plugin.json', import.meta.url), 'utf8')).version || '1.1.3';
const API_TOKEN = randomBytes(24).toString('hex');

try {
  mkdirSync(DATA_DIR, { recursive: true });
  if (existsSync(PID_FILE)) {
    const oldPid = Number(readFileSync(PID_FILE, 'utf8').trim());
    if (Number.isInteger(oldPid) && oldPid > 0 && oldPid !== process.pid) {
      try { process.kill(oldPid, 'SIGTERM'); } catch {}
    }
  }
  writeFileSync(PID_FILE, String(process.pid), 'utf8');
} catch {}

function isValidToken(provided) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(API_TOKEN, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  return /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(origin);
}

function sendJson(res, status, data, origin = '') {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = 8192) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) { resolve({}); return; }
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function startLocalApiServer(getCdp) {
  return new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      const origin = String(req.headers.origin || '');
      if (origin && !isAllowedOrigin(origin)) {
        sendJson(res, 403, { ok: false, error: 'Forbidden origin' });
        return;
      }
      if (req.method === 'OPTIONS') {
        const headers = {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        };
        if (origin && isAllowedOrigin(origin)) {
          headers['Access-Control-Allow-Origin'] = origin;
        }
        res.writeHead(204, headers);
        res.end();
        return;
      }

      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname === '/healthz') {
        sendJson(res, 200, { ok: true, version: VERSION, managed: IS_MANAGED_SIDECAR }, origin);
        return;
      }

      if (!isValidToken(url.searchParams.get('token'))) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized' }, origin);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/conversations') {
        const conversations = listRecentImageConversations();
        sendJson(res, 200, { ok: true, conversations, cdpConnected: Boolean(getCdp()?.isConnected()) }, origin);
        return;
      }

      if (req.method === 'GET' && (url.pathname === '/api/resources' || url.pathname === '/api/images')) {
        const cid = String(url.searchParams.get('cid') || '').trim();
        if (!isValidCid(cid)) {
          sendJson(res, 400, { ok: false, error: 'Invalid conversation id' }, origin);
          return;
        }
        const forceFresh = url.searchParams.get('fresh') === '1';
        const items = scanConversationResources(cid, { forceFresh }).map(it => ({
          id: it.id,
          name: it.name,
          ext: it.ext,
          kind: it.kind,
          source: it.source,
          relPath: it.relPath,
          displayPath: it.absPath,
          folderHint: it.folderHint,
          previewable: it.previewable,
          size: it.size,
          mtimeMs: it.mtimeMs,
          sourceIndex: it.sourceIndex
        }));
        sendJson(res, 200, { ok: true, cid, items }, origin);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/file') {
        const cid = String(url.searchParams.get('cid') || '').trim();
        const id = String(url.searchParams.get('id') || '').trim();
        const rel = String(url.searchParams.get('rel') || '').trim();
        // O(1) fast path for relative image files inside brain/<cid>/
        let abs = resolveSafeImageFile(cid, rel || id);
        if (!abs && (id || rel)) {
          const item = resolveAuthorizedResource(cid, id || rel);
          if (item && item.kind === 'image') abs = item.absPath;
        }
        if (!abs) {
          sendJson(res, 404, { ok: false, error: 'Not found' }, origin);
          return;
        }
        try {
          const data = readFileSync(abs);
          const headers = {
            'Content-Type': getMimeType(abs),
            'Content-Length': String(data.length),
            'Cache-Control': 'private, max-age=60',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
          };
          if (origin && isAllowedOrigin(origin)) {
            headers['Access-Control-Allow-Origin'] = origin;
          }
          res.writeHead(200, headers);
          res.end(data);
        } catch {
          sendJson(res, 500, { ok: false, error: 'Read failed' }, origin);
        }
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/preview') {
        const cid = String(url.searchParams.get('cid') || '').trim();
        const id = String(url.searchParams.get('id') || '').trim();
        const item = resolveAuthorizedResource(cid, id);
        if (!item || !item.previewable) {
          sendJson(res, 404, { ok: false, error: 'Preview unavailable' }, origin);
          return;
        }
        const preview = readSafeTextPreview(item.absPath);
        sendJson(res, preview.ok ? 200 : 500, {
          ...preview,
          name: item.name,
          ext: item.ext,
          displayPath: item.absPath
        }, origin);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/reveal') {
        const body = await readJsonBody(req).catch(() => null);
        if (!body) {
          sendJson(res, 400, { ok: false, error: 'Invalid body' }, origin);
          return;
        }
        const cid = String(body.cid || '');
        const key = String(body.id || body.relPath || body.displayPath || '');
        const item = resolveAuthorizedResource(cid, key);
        const abs = item?.absPath || (body.relPath ? resolveSafeImageFile(cid, String(body.relPath)) : '');
        if (!abs) {
          sendJson(res, 404, { ok: false, error: 'File not found' }, origin);
          return;
        }
        sendJson(res, 200, revealFileInManager(abs), origin);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/jump') {
        const body = await readJsonBody(req).catch(() => null);
        const cdp = getCdp();
        if (!body || !cdp) {
          sendJson(res, 400, { ok: false, error: 'Bad request' }, origin);
          return;
        }
        const out = await cdp.jumpToImage(String(body.cid || ''), body.item || {});
        sendJson(res, 200, out, origin);
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found' }, origin);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        port: typeof addr === 'object' && addr ? addr.port : 0
      });
    });
  });
}

function renderAuxPaneHtml(apiBase) {
  const cfg = JSON.stringify({ apiBase, token: API_TOKEN, version: VERSION });
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>会话文件墙</title>
<script src="/preload.js"></script>
<style>
:root{color-scheme:light dark;--bg:var(--background,#111318);--fg:var(--foreground,#f1f5f9);--muted:var(--muted-foreground,#94a3b8);--border:var(--border,rgba(255,255,255,.12));--card:var(--card,rgba(255,255,255,.04));--primary:var(--primary,#3b82f6);}
*{box-sizing:border-box;margin:0;padding:0}
body{padding:12px;background:var(--bg);color:var(--fg);font:12.5px/1.5 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei UI",sans-serif;}
.top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;border-bottom:1px solid var(--border);margin-bottom:10px;}
h1{font-size:14px;font-weight:600}
.bar{display:flex;gap:6px;margin-bottom:8px;align-items:center;flex-wrap:wrap;}
select,button,input{font:inherit;border-radius:7px;border:1px solid var(--border);background:var(--card);color:var(--fg);padding:5px 8px;}
button{cursor:pointer}
select{flex:1;min-width:140px}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;}
.tab{border-radius:999px;padding:3px 10px;font-size:11.5px;background:transparent;color:var(--muted)}
.tab[data-active="1"]{background:var(--primary);border-color:var(--primary);color:#fff}
.notice{display:none;margin-bottom:10px;padding:7px 10px;border-radius:8px;font-size:11.5px;background:color-mix(in srgb,var(--primary) 16%,var(--card));border:1px solid var(--border);}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;}
.card{border:1px solid var(--border);border-radius:9px;background:var(--card);overflow:hidden;display:flex;flex-direction:column;}
.thumb{width:100%;height:110px;object-fit:cover;background:rgba(0,0,0,.22);cursor:pointer;display:block;}
.fbadge{width:100%;height:110px;background:rgba(0,0,0,.2);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;cursor:pointer;padding:8px;text-align:center;}
.ext{padding:3px 9px;border-radius:6px;font-size:12px;font-weight:700;background:rgba(99,102,241,.22);color:#a5b4fc;}
.ext.pkg{background:rgba(245,158,11,.22);color:#fcd34d;}
.ext.doc{background:rgba(16,185,129,.22);color:#6ee7b7;}
.ext.other{background:rgba(148,163,184,.22);color:#cbd5e1;}
.folder{font-size:10.5px;color:var(--muted);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.meta{padding:6px 8px;font-size:11px;display:flex;flex-direction:column;gap:2px}
.name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500}
.sub{color:var(--muted);font-size:10.5px}
.acts{display:flex;gap:6px;padding:0 8px 8px}
.acts button{flex:1;font-size:11px;padding:4px 6px}
.empty{padding:28px 12px;text-align:center;color:var(--muted)}
</style>
</head>
<body>
<div class="top">
  <h1>会话文件墙</h1>
  <button id="refreshBtn" type="button">刷新</button>
</div>
<div class="bar">
  <select id="convSel"></select>
</div>
<div id="tabs" class="tabs"></div>
<div id="notice" class="notice"></div>
<div id="grid" class="grid"></div>
<script>
const CFG = ${cfg};
const convSel = document.getElementById('convSel');
const tabsEl = document.getElementById('tabs');
const noticeEl = document.getElementById('notice');
const grid = document.getElementById('grid');
const refreshBtn = document.getElementById('refreshBtn');
let curFilter = 'all';
let curItems = [];
let noticeTimer = null;

function showNotice(msg){
  noticeEl.textContent = msg;
  noticeEl.style.display = 'block';
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { noticeEl.style.display = 'none'; }, 3200);
}
function fmtSize(b){if(!b)return '';if(b<1024)return b+' B';if(b<1048576)return (b/1024).toFixed(1)+' KB';return (b/1048576).toFixed(2)+' MB';}

async function loadConvs() {
  const r = await fetch(CFG.apiBase + '/api/conversations?token=' + encodeURIComponent(CFG.token));
  const data = await r.json();
  const list = data.conversations || [];
  const prev = convSel.value;
  convSel.replaceChildren();
  for (const c of list) {
    const opt = document.createElement('option');
    opt.value = c.cid;
    const d = new Date(c.latestMtime);
    const ts = (d.getMonth() + 1) + '-' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    opt.textContent = c.cid.slice(0, 8) + '... (' + c.count + '项 · 图' + c.imageCount + '/包' + c.packageCount + '/码' + c.codeCount + ' · ' + ts + ')';
    convSel.appendChild(opt);
  }
  if (prev && list.some(x => x.cid === prev)) convSel.value = prev;
  await loadItems();
}

async function loadItems() {
  const cid = convSel.value;
  if (!cid) { curItems = []; renderItems(); return; }
  const r = await fetch(CFG.apiBase + '/api/resources?cid=' + encodeURIComponent(cid) + '&token=' + encodeURIComponent(CFG.token));
  const data = await r.json();
  curItems = [...(data.items || [])].reverse();
  renderItems();
}

function renderItems() {
  const cid = convSel.value;
  tabsEl.replaceChildren();
  const counts = {
    all: curItems.length,
    image: curItems.filter(x => x.kind === 'image').length,
    package: curItems.filter(x => x.kind === 'package').length,
    code: curItems.filter(x => x.kind === 'code').length,
    doc: curItems.filter(x => x.kind === 'doc').length,
    other: curItems.filter(x => x.kind === 'other').length
  };
  const defs = [['all','全部'],['image','图片'],['package','安装包'],['code','代码'],['doc','文档']];
  if (counts.other > 0) defs.push(['other','其他']);
  for (const [k, l] of defs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab';
    b.setAttribute('data-active', curFilter === k ? '1' : '0');
    b.textContent = l + ' (' + counts[k] + ')';
    b.addEventListener('click', () => { curFilter = k; renderItems(); });
    tabsEl.appendChild(b);
  }

  grid.replaceChildren();
  const shown = curFilter === 'all' ? curItems : curItems.filter(x => x.kind === curFilter);
  if (!shown.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = '暂无匹配的文件资源。';
    grid.appendChild(e);
    return;
  }
  for (const item of shown) {
    const card = document.createElement('div');
    card.className = 'card';
    if (item.kind === 'image') {
      const img = document.createElement('img');
      img.className = 'thumb';
      const q = item.relPath ? ('&rel=' + encodeURIComponent(item.relPath)) : ('&id=' + encodeURIComponent(item.id));
      img.src = CFG.apiBase + '/api/file?cid=' + encodeURIComponent(cid) + q + '&token=' + encodeURIComponent(CFG.token);
      img.alt = item.name;
      img.addEventListener('click', () => window.open(img.src, '_blank', 'noopener'));
      card.appendChild(img);
    } else {
      const box = document.createElement('div');
      box.className = 'fbadge';
      const ext = document.createElement('span');
      ext.className = 'ext ' + (item.kind === 'package' ? 'pkg' : (item.kind === 'doc' ? 'doc' : (item.kind === 'other' ? 'other' : '')));
      ext.textContent = item.ext || 'FILE';
      const fld = document.createElement('div');
      fld.className = 'folder';
      fld.textContent = item.folderHint || '';
      box.appendChild(ext);
      box.appendChild(fld);
      box.addEventListener('click', () => {
        void fetch(CFG.apiBase + '/api/reveal?token=' + encodeURIComponent(CFG.token), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cid, id: item.id })
        });
      });
      card.appendChild(box);
    }

    const meta = document.createElement('div');
    meta.className = 'meta';
    const nm = document.createElement('div');
    nm.className = 'name';
    nm.title = item.displayPath || item.name;
    nm.textContent = item.name;
    const sub = document.createElement('div');
    sub.className = 'sub';
    sub.textContent = (item.ext || '') + (item.size ? ' · ' + fmtSize(item.size) : '');
    meta.appendChild(nm);
    meta.appendChild(sub);
    card.appendChild(meta);

    const acts = document.createElement('div');
    acts.className = 'acts';
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.textContent = '定位消息';
    jump.addEventListener('click', async () => {
      try {
        const res = await fetch(CFG.apiBase + '/api/jump?token=' + encodeURIComponent(CFG.token), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cid, item })
        });
        const j = await res.json();
        if (!j.ok) showNotice(j.error || '当前页面未渲染该历史项，可点「打开位置」查看原文件。');
      } catch {
        showNotice('跳转失败，请确认会话窗口已打开。');
      }
    });
    const rev = document.createElement('button');
    rev.type = 'button';
    rev.textContent = '打开位置';
    rev.addEventListener('click', () => {
      void fetch(CFG.apiBase + '/api/reveal?token=' + encodeURIComponent(CFG.token), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cid, id: item.id })
      });
    });
    acts.appendChild(jump);
    acts.appendChild(rev);
    card.appendChild(acts);
    grid.appendChild(card);
  }
}

convSel.addEventListener('change', () => { void loadItems(); });
refreshBtn.addEventListener('click', () => { void loadConvs(); });
void loadConvs();
</script>
</body>
</html>`;
}

let cdpInjector = null;
const { server: apiServer, port: apiPort } = await startLocalApiServer(() => cdpInjector);
const apiBase = `http://127.0.0.1:${apiPort}`;

cdpInjector = createCdpInjector({ apiBase, token: API_TOKEN, version: VERSION });
cdpInjector.start();

if (IS_MANAGED_SIDECAR) {
  try {
    const { SidecarApp } = await import('sidecar_sdk');
    const app = new SidecarApp();
    app.page('/', () => renderAuxPaneHtml(apiBase));
    app.run();
  } catch (err) {
    console.error('[chat-images] sidecar web UI error:', err?.message || err);
  }
}

const cleanupPid = () => {
  try {
    if (existsSync(PID_FILE) && Number(readFileSync(PID_FILE, 'utf8').trim()) === process.pid) {
      unlinkSync(PID_FILE);
    }
  } catch {}
};

const shutdown = () => {
  cdpInjector?.stop();
  try { apiServer.close(); } catch {}
  cleanupPid();
  setTimeout(() => process.exit(0), 100);
};

if (IS_MANAGED_SIDECAR) {
  let reloadTimer = null;
  try {
    const watcher = watch(HERE, { recursive: true }, (_ev, filename) => {
      if (!filename || !/\.(?:mjs|js|json)$/i.test(String(filename))) return;
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(shutdown, 350);
    });
    watcher.unref?.();
  } catch {}
} else {
  // Standalone fallback guard: exit cleanly if Antigravity closes and CDP stays gone for ~15s
  let missedTicks = 0;
  const orphanGuard = setInterval(() => {
    if (cdpInjector?.isConnected() || readDebugPort() > 0) {
      missedTicks = 0;
    } else if (++missedTicks >= 3) {
      shutdown();
    }
  }, 5000);
  orphanGuard.unref?.();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
setInterval(() => {}, 1 << 30);

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, watch, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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
const VERSION = JSON.parse(readFileSync(new URL('../../plugin.json', import.meta.url), 'utf8')).version || '1.2.3';
const API_TOKEN = randomBytes(24).toString('hex');
const IS_DIRECT_RUN = (() => {
  if (!process.argv[1]) return false;
  const a = resolve(process.argv[1]);
  const b = fileURLToPath(import.meta.url);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
})();

if (IS_DIRECT_RUN) {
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
}

function isValidToken(provided, expected = API_TOKEN) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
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

export function startLocalApiServer(getCdp, opts = {}) {
  const serverToken = opts.token || API_TOKEN;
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

      if (!isValidToken(url.searchParams.get('token'), serverToken)) {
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
          mediaType: it.mediaType || '',
          source: it.source,
          relPath: it.relPath,
          displayPath: it.absPath,
          folderHint: it.folderHint,
          previewable: it.previewable,
          size: it.size,
          mtimeMs: it.mtimeMs,
          sortTimeMs: it.sortTimeMs || it.mtimeMs,
          sourceIndex: it.sourceIndex
        }));
        sendJson(res, 200, { ok: true, cid, items }, origin);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/file') {
        const cid = String(url.searchParams.get('cid') || '').trim();
        const id = String(url.searchParams.get('id') || '').trim();
        const rel = String(url.searchParams.get('rel') || '').trim();
        let abs = resolveSafeImageFile(cid, rel || id);
        if (!abs && (id || rel)) {
          const item = resolveAuthorizedResource(cid, id || rel);
          if (item && (item.kind === 'image' || item.kind === 'media')) abs = item.absPath;
        }
        if (!abs) {
          sendJson(res, 404, { ok: false, error: 'Not found' }, origin);
          return;
        }
        try {
          const st = statSync(abs);
          const total = st.size;
          const headers = {
            'Content-Type': getMimeType(abs),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'private, max-age=60',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
          };
          if (origin && isAllowedOrigin(origin)) {
            headers['Access-Control-Allow-Origin'] = origin;
          }
          const rangeHeader = String(req.headers.range || '').trim();
          if (rangeHeader) {
            const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader);
            if (!m || (!m[1] && !m[2]) || total === 0) {
              res.writeHead(416, { ...headers, 'Content-Range': `bytes */${total}` });
              res.end();
              return;
            }
            let start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
            let end = m[1] ? (m[2] ? Math.min(total - 1, Number(m[2])) : total - 1) : total - 1;
            if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= total || start > end) {
              res.writeHead(416, { ...headers, 'Content-Range': `bytes */${total}` });
              res.end();
              return;
            }
            headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
            headers['Content-Length'] = String(end - start + 1);
            res.writeHead(206, headers);
            const stream = createReadStream(abs, { start, end });
            stream.on('error', () => { if (!res.destroyed) res.destroy(); });
            stream.pipe(res);
            return;
          }
          headers['Content-Length'] = String(total);
          res.writeHead(200, headers);
          if (total === 0) {
            res.end();
            return;
          }
          const stream = createReadStream(abs);
          stream.on('error', () => { if (!res.destroyed) res.destroy(); });
          stream.pipe(res);
        } catch {
          if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'Read failed' }, origin);
          else res.destroy();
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
        sendJson(res, (preview.ok || preview.binary) ? 200 : 500, {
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
:root{color-scheme:light dark;--bg:var(--background,#111318);--fg:var(--foreground,#f1f5f9);--muted:var(--muted-foreground,#94a3b8);--border:var(--border,rgba(255,255,255,.12));--card:var(--card,rgba(255,255,255,.04));--primary:var(--primary,#3b82f6);--secondary:var(--secondary,rgba(255,255,255,.06));}
*{box-sizing:border-box;margin:0;padding:0}
body{padding:12px;background:var(--bg);color:var(--fg);font:12.5px/1.5 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei UI",sans-serif;}
.top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;border-bottom:1px solid var(--border);margin-bottom:10px;}
.top-acts{display:flex;align-items:center;gap:5px;}
h1{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.bar{display:flex;gap:6px;margin-bottom:8px;align-items:center;flex-wrap:wrap;}
.search-bar{display:flex;gap:6px;margin-bottom:8px;align-items:center;}
select,button,input{font:inherit;border-radius:7px;border:1px solid var(--border);background:var(--card);color:var(--fg);padding:5px 8px;}
button{cursor:pointer}
select{flex:1;min-width:130px;max-width:100%;}
.search{flex:1;min-width:0;background:color-mix(in srgb,var(--fg) 4%,transparent);}
.ftoggle,.resetbtn{flex:0 0 auto;font-size:11.5px;padding:5px 8px;background:transparent;color:var(--muted);white-space:nowrap;}
.ftoggle:hover,.resetbtn:hover{border-color:var(--primary);color:var(--fg);}
.ftoggle[data-open="1"],.ftoggle[data-active="1"]{background:color-mix(in srgb,var(--primary) 16%,transparent);border-color:color-mix(in srgb,var(--primary) 55%,var(--border));color:var(--fg);}
.filters{display:flex;flex-direction:column;gap:6px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--border);}
.filters-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:6px;}
.fsel,.srcsel{width:100%;min-width:0;height:28px;padding:0 6px;font-size:11.5px;flex:none;}
.filters-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:22px;}
.pvtoggle{border-radius:999px;padding:2px 9px;font-size:11px;background:transparent;color:var(--muted);white-space:nowrap;}
.pvtoggle:hover{border-color:var(--primary);color:var(--fg);}
.pvtoggle[data-active="1"]{background:var(--primary);border-color:var(--primary);color:#fff;}
.fstat{font-size:11px;color:var(--muted);white-space:nowrap;}
.chips{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px;}
.chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 7px;border-radius:999px;font-size:10.5px;border:1px solid color-mix(in srgb,var(--primary) 45%,var(--border));background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.chip:hover{border-color:var(--primary);}
.empty-btn{margin-top:10px;padding:5px 12px;font-size:11.5px;background:var(--secondary);}
.empty-btn:hover{border-color:var(--primary);}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;}
.tab{border-radius:999px;padding:3px 10px;font-size:11.5px;background:transparent;color:var(--muted)}
.tab[data-active="1"]{background:var(--primary);border-color:var(--primary);color:#fff}
.notice{display:none;margin-bottom:10px;padding:7px 10px;border-radius:8px;font-size:11.5px;background:color-mix(in srgb,var(--primary) 16%,var(--card));border:1px solid var(--border);}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:10px;}
.card{border:1px solid var(--border);border-radius:9px;background:var(--card);overflow:hidden;display:flex;flex-direction:column;}
.thumb-wrap,.fbadge{position:relative;width:100%;height:110px;background:rgba(0,0,0,.2);cursor:pointer;overflow:hidden;}
.thumb{width:100%;height:100%;object-fit:cover;display:block;}
.fbadge{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:8px;text-align:center;}
.tag{position:absolute;top:6px;left:6px;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:600;background:rgba(15,23,42,.82);color:#e2e8f0;}
.tag.upload{background:rgba(37,99,235,.88);color:#fff;}
.tag.artifact{background:rgba(5,150,105,.88);color:#fff;}
.tag.scratch{background:rgba(71,85,105,.88);color:#fff;}
.tag.ref{background:rgba(124,58,237,.88);color:#fff;}
.ext{padding:3px 9px;border-radius:6px;font-size:12px;font-weight:700;background:rgba(99,102,241,.22);color:#a5b4fc;border:1px solid rgba(129,140,248,.35);}
.ext.package{background:rgba(245,158,11,.22);color:#fcd34d;border-color:rgba(251,191,36,.35);}
.ext.media{background:rgba(236,72,153,.22);color:#f9a8d4;border-color:rgba(244,114,182,.35);}
.ext.doc{background:rgba(16,185,129,.22);color:#6ee7b7;border-color:rgba(52,211,153,.35);}
.ext.other{background:rgba(148,163,184,.22);color:#cbd5e1;border-color:rgba(148,163,184,.35);}
body[data-ptmod-theme="light"] .thumb-wrap,body[data-ptmod-theme="light"] .fbadge{background:rgba(15,23,42,.05);}
body[data-ptmod-theme="light"] .ext{background:rgba(79,70,229,.12);color:#3730a3;border-color:rgba(79,70,229,.28);}
body[data-ptmod-theme="light"] .ext.package{background:rgba(217,119,6,.13);color:#92400e;border-color:rgba(217,119,6,.3);}
body[data-ptmod-theme="light"] .ext.media{background:rgba(190,24,93,.12);color:#9d174d;border-color:rgba(190,24,93,.28);}
body[data-ptmod-theme="light"] .ext.doc{background:rgba(5,150,105,.12);color:#065f46;border-color:rgba(5,150,105,.28);}
body[data-ptmod-theme="light"] .ext.other{background:rgba(71,85,105,.12);color:#334155;border-color:rgba(71,85,105,.26);}
body[data-ptmod-theme="light"] .fsel,body[data-ptmod-theme="light"] .srcsel{background:var(--bg,#fff);}
body[data-ptmod-theme="light"] .ftoggle[data-open="1"],body[data-ptmod-theme="light"] .ftoggle[data-active="1"],body[data-ptmod-theme="light"] .chip{color:#1e293b;}
.media-player{width:100%;max-width:86vw;max-height:74vh;border-radius:8px;outline:none;background:#000;}
.folder{font-size:10.5px;color:var(--muted);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.meta{padding:6px 8px;font-size:11px;display:flex;flex-direction:column;gap:2px}
.name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500}
.sub{color:var(--muted);font-size:10.5px;display:flex;justify-content:space-between;gap:4px;}
.acts{display:flex;gap:4px;padding:0 7px 8px}
.acts button{flex:1;min-width:0;font-size:10.5px;padding:4px 3px;background:var(--secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.acts button:hover{border-color:var(--primary)}
.empty{grid-column:1 / -1;padding:28px 12px;text-align:center;color:var(--muted)}
.modal{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.84);backdrop-filter:blur(6px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px;}
.lb-stage{flex:1;width:100%;display:flex;align-items:center;justify-content:center;overflow:auto;}
.lb-img{max-width:94vw;max-height:78vh;object-fit:contain;border-radius:8px;cursor:zoom-in;}
.lb-img.zoomed{max-width:none;max-height:none;cursor:zoom-out;}
.lb-bar{margin-top:10px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center;padding:7px 10px;border-radius:9px;background:rgba(20,22,28,.92);border:1px solid rgba(255,255,255,.14);color:#f8fafc;font-size:11.5px;}
.pv-box{width:100%;height:100%;max-width:860px;max-height:92vh;display:flex;flex-direction:column;border-radius:10px;background:var(--bg);color:var(--fg);border:1px solid var(--border);overflow:hidden;}
.pv-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid var(--border);}
.pv-hdr-btns{display:flex;gap:5px;flex-wrap:wrap;flex-shrink:0;}
.pv-bar{display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--border);}
.pv-scroll{flex:1;min-height:0;overflow:auto;padding:8px 0;}
.pv-pre{margin:0;padding:4px 12px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word;user-select:text;}
.pv-line{display:flex;align-items:flex-start;padding:0 12px 0 6px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;line-height:1.5;user-select:text;}
.pv-ln{flex:0 0 42px;padding-right:8px;text-align:right;color:var(--muted);user-select:none;font-size:10.5px;}
.pv-lt{flex:1;min-width:0;white-space:pre-wrap;word-break:break-word;}
mark{background:rgba(245,158,11,.35);color:inherit;border-radius:2px;padding:0 1px;}
</style>
</head>
<body>
<div class="top">
  <h1 id="titleTxt">会话文件墙</h1>
  <div class="top-acts">
    <button id="langBtn" type="button">EN</button>
    <button id="sortBtn" type="button">最新在前</button>
    <button id="refreshBtn" type="button">刷新</button>
  </div>
</div>
<div class="bar">
  <select id="convSel"></select>
</div>
<div class="search-bar">
  <input id="searchInp" class="search" type="search" placeholder="搜索名称/路径/扩展名，支持空格与 -排除…">
  <button id="filterToggle" class="ftoggle" type="button">筛选</button>
  <button id="resetBtn" class="resetbtn" type="button" style="display:none">重置</button>
</div>
<div id="filtersBox" class="filters">
  <div class="filters-grid">
    <select id="srcSel" class="srcsel"></select>
    <select id="extSel" class="fsel"></select>
    <select id="folderSel" class="fsel"></select>
    <select id="timeSel" class="fsel"></select>
    <select id="sizeSel" class="fsel"></select>
    <select id="sortSel" class="fsel"></select>
  </div>
  <div class="filters-foot">
    <button id="pvToggle" class="pvtoggle" type="button">仅可预览</button>
    <span id="fStat" class="fstat"></span>
  </div>
</div>
<div id="chips" class="chips" style="display:none"></div>
<div id="tabs" class="tabs"></div>
<div id="notice" class="notice"></div>
<div id="grid" class="grid"></div>
<script>
const CFG = ${cfg};
const LANG_KEY = 'ptmod-ci-lang';
const FILTERS_OPEN_KEY = 'ptmod-ci-filters-open';
const I18N = {
  zh: {
    title: '会话文件墙',
    sortTimeDesc: '最新在前', sortTimeAsc: '最早在前', sortNameAsc: '名称 A-Z', sortNameDesc: '名称 Z-A', sortSizeDesc: '体积大-小', sortSizeAsc: '体积小-大', sortTip: '点击切换当前排序方向',
    refresh: '刷新', langSwitch: 'EN',
    searchPh: '搜索名称/路径/扩展名，支持空格与 -排除…',
    filterBtn: '筛选', filterCollapse: '收起', filterTip: '展开或收起多维筛选条件', resetFilters: '重置', resetAllBtn: '重置筛选',
    srcAll: '全部来源', srcUpload: '上传', srcArtifact: '产物', srcScratch: '临时', srcRef: '引用',
    extAll: '全部格式', folderAll: '全部目录', convRoot: '会话根目录',
    timeAll: '全部时间', timeToday: '今天', time24h: '近 24 小时', time7d: '近 7 天', time30d: '近 30 天',
    sizeAll: '全部大小', sizeLt10k: '< 10 KB', size10k1m: '10 KB - 1 MB', size1m10m: '1 - 10 MB', sizeGt10m: '>= 10 MB',
    previewOnly: '仅可预览', statFiltered: '匹配 {shown} / {total}', statTotal: '共 {total} 项',
    chipKind: '类型', chipSrc: '来源', chipExt: '格式', chipFolder: '目录', chipTime: '时间', chipSize: '大小', chipSearch: '搜索', chipRemoveTip: '移除此筛选',
    tabAll: '全部', tabImage: '图片', tabMedia: '媒体', tabPackage: '安装包', tabCode: '代码', tabDoc: '文档', tabOther: '其他',
    empty: '暂无匹配的文件资源。', emptyFiltered: '当前筛选条件下无匹配文件。', jump: '定位', view: '查看', play: '播放', path: '路径', folder: '位置',
    jumpMissing: '当前页面未渲染该历史项，可直接查看或点「位置」。', jumpFail: '跳转失败，请确认会话窗口已打开。',
    copiedPath: '已复制文件路径', copiedText: '已复制源码内容', copyFail: '复制失败',
    lbPrev: '上一张', lbNext: '下一张', lbJump: '定位', lbFolder: '位置', lbClose: '关闭',
    pvLoading: '正在加载文件内容…', pvBinary: '检测到二进制内容，无法以纯文本预览，请点「位置」打开原文件。',
    pvReadFail: '读取失败', pvLoadFail: '加载失败', pvTruncated: '\\n\\n... [仅预览前 256 KB]',
    pvFilterPh: '在文件内检索关键字…', pvMatches: '{n} 处匹配', pvNoMatch: '无匹配行',
    pvCopyBody: '复制内容', pvCopyPath: '复制路径', unitItems: '项'
  },
  en: {
    title: 'Chat File Wall',
    sortTimeDesc: 'Newest', sortTimeAsc: 'Oldest', sortNameAsc: 'Name A-Z', sortNameDesc: 'Name Z-A', sortSizeDesc: 'Largest', sortSizeAsc: 'Smallest', sortTip: 'Click to flip sort direction',
    refresh: 'Refresh', langSwitch: '中',
    searchPh: 'Search name/path/ext (space=AND, -exclude)…',
    filterBtn: 'Filters', filterCollapse: 'Hide', filterTip: 'Toggle multi-criteria filters', resetFilters: 'Reset', resetAllBtn: 'Reset filters',
    srcAll: 'All sources', srcUpload: 'Upload', srcArtifact: 'Artifact', srcScratch: 'Scratch', srcRef: 'Ref',
    extAll: 'All types', folderAll: 'All folders', convRoot: 'Conv root',
    timeAll: 'Any time', timeToday: 'Today', time24h: 'Last 24h', time7d: 'Last 7d', time30d: 'Last 30d',
    sizeAll: 'Any size', sizeLt10k: '< 10 KB', size10k1m: '10 KB - 1 MB', size1m10m: '1 - 10 MB', sizeGt10m: '>= 10 MB',
    previewOnly: 'Previewable', statFiltered: '{shown} / {total}', statTotal: '{total} items',
    chipKind: 'Kind', chipSrc: 'Source', chipExt: 'Ext', chipFolder: 'Folder', chipTime: 'Time', chipSize: 'Size', chipSearch: 'Query', chipRemoveTip: 'Remove filter',
    tabAll: 'All', tabImage: 'Images', tabMedia: 'Media', tabPackage: 'Packages', tabCode: 'Code', tabDoc: 'Docs', tabOther: 'Other',
    empty: 'No matching resources.', emptyFiltered: 'No files match the active filters.', jump: 'Jump', view: 'View', play: 'Play', path: 'Path', folder: 'Folder',
    jumpMissing: 'Item is not currently mounted in DOM. Click View or Folder.', jumpFail: 'Jump failed; ensure conversation window is open.',
    copiedPath: 'File path copied', copiedText: 'Source copied', copyFail: 'Copy failed',
    lbPrev: 'Prev', lbNext: 'Next', lbJump: 'Jump', lbFolder: 'Folder', lbClose: 'Close',
    pvLoading: 'Loading preview…', pvBinary: 'Binary file cannot be previewed as text. Click Folder to open it.',
    pvReadFail: 'Read failed', pvLoadFail: 'Load failed', pvTruncated: '\\n\\n... [Capped at first 256 KB]',
    pvFilterPh: 'Find or filter inside file…', pvMatches: '{n} match(es)', pvNoMatch: 'No matching lines',
    pvCopyBody: 'Copy Text', pvCopyPath: 'Copy Path', unitItems: ''
  }
};

let curLang = (() => {
  try { const v = localStorage.getItem(LANG_KEY); if (v === 'zh' || v === 'en') return v; } catch {}
  return String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
})();
let filtersOpen = (() => {
  try { const v = localStorage.getItem(FILTERS_OPEN_KEY); if (v === '0') return false; if (v === '1') return true; } catch {}
  return true;
})();
let curFilter = 'all';
let curSource = 'all';
let curExt = 'all';
let curFolder = 'all';
let curTime = 'all';
let curSize = 'all';
let previewOnly = false;
let curSearch = '';
let sortMode = 'time_desc';
let curItems = [];
let curConvs = [];
let lbIdx = -1;
let lbZoomed = false;
let noticeTimer = null;

function tr(k, vars) {
  let s = (I18N[curLang] || I18N.zh)[k] || I18N.zh[k] || k;
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace('{' + a + '}', String(b));
  return s;
}

function updateThemeAttr() {
  try {
    const bg = getComputedStyle(document.body).backgroundColor || '';
    const m = bg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/i);
    if (m) {
      const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
      document.body.setAttribute('data-ptmod-theme', lum >= 140 ? 'light' : 'dark');
    }
  } catch {}
}

const titleTxt = document.getElementById('titleTxt');
const langBtn = document.getElementById('langBtn');
const sortBtn = document.getElementById('sortBtn');
const refreshBtn = document.getElementById('refreshBtn');
const convSel = document.getElementById('convSel');
const searchInp = document.getElementById('searchInp');
const filterToggle = document.getElementById('filterToggle');
const resetBtn = document.getElementById('resetBtn');
const filtersBox = document.getElementById('filtersBox');
const srcSel = document.getElementById('srcSel');
const extSel = document.getElementById('extSel');
const folderSel = document.getElementById('folderSel');
const timeSel = document.getElementById('timeSel');
const sizeSel = document.getElementById('sizeSel');
const sortSel = document.getElementById('sortSel');
const pvToggle = document.getElementById('pvToggle');
const fStat = document.getElementById('fStat');
const chipsEl = document.getElementById('chips');
const tabsEl = document.getElementById('tabs');
const noticeEl = document.getElementById('notice');
const grid = document.getElementById('grid');

function showNotice(msg){
  noticeEl.textContent = msg;
  noticeEl.style.display = 'block';
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { noticeEl.style.display = 'none'; }, 3200);
}
function fmtSize(b){if(!b)return '';if(b<1024)return b+' B';if(b<1048576)return (b/1024).toFixed(1)+' KB';return (b/1048576).toFixed(2)+' MB';}
function fmtTime(ms){if(!ms)return '';const d=new Date(ms);const p=v=>String(v).padStart(2,'0');return p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());}
async function copyText(txt, okMsg){try{await navigator.clipboard.writeText(String(txt||''));showNotice(okMsg);}catch{showNotice(tr('copyFail'));}}
function srcLabel(src){if(src==='upload')return tr('srcUpload');if(src==='artifact')return tr('srcArtifact');if(src==='scratch')return tr('srcScratch');if(src==='ref')return tr('srcRef');return src||'';}
function folderLabel(raw){if(!raw)return '';if(raw==='会话根目录'&&curLang==='en')return tr('convRoot');return raw;}
function kindLabel(k){if(k==='image')return tr('tabImage');if(k==='media')return tr('tabMedia');if(k==='package')return tr('tabPackage');if(k==='code')return tr('tabCode');if(k==='doc')return tr('tabDoc');if(k==='other')return tr('tabOther');return tr('tabAll');}
function sortLabel(m){if(m==='time_asc')return tr('sortTimeAsc');if(m==='name_asc')return tr('sortNameAsc');if(m==='name_desc')return tr('sortNameDesc');if(m==='size_desc')return tr('sortSizeDesc');if(m==='size_asc')return tr('sortSizeAsc');return tr('sortTimeDesc');}
function timeLabel(v){if(v==='today')return tr('timeToday');if(v==='24h')return tr('time24h');if(v==='7d')return tr('time7d');if(v==='30d')return tr('time30d');return tr('timeAll');}
function sizeLabel(v){if(v==='lt10k')return tr('sizeLt10k');if(v==='10k_1m')return tr('size10k1m');if(v==='1m_10m')return tr('size1m10m');if(v==='gt10m')return tr('sizeGt10m');return tr('sizeAll');}

function populateStatic(sel, opts, curVal) {
  sel.replaceChildren();
  for (const [val, text] of opts) {
    const o = document.createElement('option');
    o.value = val;
    o.textContent = text;
    sel.appendChild(o);
  }
  sel.value = curVal;
}

function populateFacet(sel, allText, baseItems, valFn, labelFn, curVal) {
  const counts = new Map();
  for (const it of baseItems) {
    const v = String(valFn(it) || '');
    if (!v) continue;
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  const entries = [...counts.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
  sel.replaceChildren();
  const a0 = document.createElement('option');
  a0.value = 'all';
  a0.textContent = allText;
  sel.appendChild(a0);
  if (curVal !== 'all' && !counts.has(curVal)) {
    const ko = document.createElement('option');
    ko.value = curVal;
    ko.textContent = labelFn(curVal) + ' (0)';
    sel.appendChild(ko);
  }
  for (const [val, cnt] of entries) {
    const o = document.createElement('option');
    o.value = val;
    o.textContent = labelFn(val) + ' (' + cnt + ')';
    sel.appendChild(o);
  }
  sel.value = curVal;
}

function activeFilterCount(includeSearch = true, includeKind = true) {
  let n = 0;
  if (includeKind && curFilter !== 'all') n += 1;
  if (curSource !== 'all') n += 1;
  if (curExt !== 'all') n += 1;
  if (curFolder !== 'all') n += 1;
  if (curTime !== 'all') n += 1;
  if (curSize !== 'all') n += 1;
  if (previewOnly) n += 1;
  if (includeSearch && curSearch.trim()) n += 1;
  return n;
}

function resetAllFilters() {
  curSearch = '';
  searchInp.value = '';
  curFilter = 'all';
  curSource = 'all';
  curExt = 'all';
  curFolder = 'all';
  curTime = 'all';
  curSize = 'all';
  previewOnly = false;
  renderItems();
}

function flipSortDirection() {
  const map = { time_desc: 'time_asc', time_asc: 'time_desc', name_asc: 'name_desc', name_desc: 'name_asc', size_desc: 'size_asc', size_asc: 'size_desc' };
  sortMode = map[sortMode] || 'time_desc';
  applyChromeLabels();
  renderItems();
}

function applyChromeLabels() {
  titleTxt.textContent = tr('title');
  langBtn.textContent = tr('langSwitch');
  sortBtn.textContent = sortLabel(sortMode);
  sortBtn.title = tr('sortTip');
  refreshBtn.textContent = tr('refresh');
  searchInp.placeholder = tr('searchPh');
  filterToggle.title = tr('filterTip');
  resetBtn.textContent = tr('resetFilters');
  populateStatic(timeSel, [['all', tr('timeAll')], ['today', tr('timeToday')], ['24h', tr('time24h')], ['7d', tr('time7d')], ['30d', tr('time30d')]], curTime);
  populateStatic(sizeSel, [['all', tr('sizeAll')], ['lt10k', tr('sizeLt10k')], ['10k_1m', tr('size10k1m')], ['1m_10m', tr('size1m10m')], ['gt10m', tr('sizeGt10m')]], curSize);
  populateStatic(sortSel, [['time_desc', tr('sortTimeDesc')], ['time_asc', tr('sortTimeAsc')], ['name_asc', tr('sortNameAsc')], ['name_desc', tr('sortNameDesc')], ['size_desc', tr('sortSizeDesc')], ['size_asc', tr('sortSizeAsc')]], sortMode);
}

function renderConvOptions(preserveCid) {
  const prev = preserveCid || convSel.value;
  convSel.replaceChildren();
  for (const c of curConvs) {
    const opt = document.createElement('option');
    opt.value = c.cid;
    const ts = fmtTime(c.latestMtime);
    const labelHead = c.title ? (c.title + ' · ') : '';
    const countLabel = c.count + tr('unitItems');
    opt.textContent = labelHead + countLabel + ' (' + c.cid.slice(0, 8) + ') · ' + ts;
    convSel.appendChild(opt);
  }
  if (prev && curConvs.some(x => x.cid === prev)) convSel.value = prev;
}

async function loadConvs() {
  const prev = convSel.value;
  const r = await fetch(CFG.apiBase + '/api/conversations?token=' + encodeURIComponent(CFG.token));
  const data = await r.json();
  curConvs = data.conversations || [];
  renderConvOptions(prev);
  await loadItems();
}

async function loadItems() {
  const cid = convSel.value;
  if (!cid) { curItems = []; renderItems(); return; }
  const r = await fetch(CFG.apiBase + '/api/resources?cid=' + encodeURIComponent(cid) + '&fresh=1&token=' + encodeURIComponent(CFG.token));
  const data = await r.json();
  curItems = Array.isArray(data.items) ? data.items : [];
  renderItems();
}

function parseSearchQuery(raw) {
  const tokens = String(raw || '').trim().toLowerCase().split(/\\s+/).filter(Boolean);
  const inc = [];
  const exc = [];
  for (const t of tokens) {
    if (t.length > 1 && t.startsWith('-')) {
      const val = t.slice(1);
      exc.push(val.startsWith('*.') && val.length > 2 ? val.slice(1) : val);
    } else {
      inc.push(t.startsWith('*.') && t.length > 2 ? t.slice(1) : t);
    }
  }
  return { inc, exc };
}

function itemMatchesSearch(item, parsed) {
  if (!parsed.inc.length && !parsed.exc.length) return true;
  const hay = [item.name || '', item.ext || '', item.folderHint || '', folderLabel(item.folderHint || ''), item.relPath || '', item.displayPath || ''].join('\\n').toLowerCase();
  for (const t of parsed.inc) if (!hay.includes(t)) return false;
  for (const t of parsed.exc) if (hay.includes(t)) return false;
  return true;
}

function itemMatchesTime(item, tf, nowMs, todayStartMs) {
  if (!tf || tf === 'all') return true;
  const ts = Number(item.sortTimeMs || item.mtimeMs || 0);
  if (!ts) return false;
  if (tf === 'today') return ts >= todayStartMs;
  if (tf === '24h') return ts >= nowMs - 86400000;
  if (tf === '7d') return ts >= nowMs - 7 * 86400000;
  if (tf === '30d') return ts >= nowMs - 30 * 86400000;
  return true;
}

function itemMatchesSize(item, sf) {
  if (!sf || sf === 'all') return true;
  const sz = Number(item.size || 0);
  if (sf === 'lt10k') return sz < 10240;
  if (sf === '10k_1m') return sz >= 10240 && sz < 1048576;
  if (sf === '1m_10m') return sz >= 1048576 && sz < 10485760;
  if (sf === 'gt10m') return sz >= 10485760;
  return true;
}

function filterItems(skipKey = '') {
  const parsed = skipKey === 'search' ? { inc: [], exc: [] } : parseSearchQuery(curSearch);
  const nowMs = Date.now();
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  const todayStartMs = d.getTime();
  return curItems.filter(item => {
    if (skipKey !== 'source' && curSource !== 'all' && item.source !== curSource) return false;
    if (skipKey !== 'kind' && curFilter !== 'all' && item.kind !== curFilter) return false;
    if (skipKey !== 'ext' && curExt !== 'all' && String(item.ext || '') !== curExt) return false;
    if (skipKey !== 'folder' && curFolder !== 'all' && String(item.folderHint || '') !== curFolder) return false;
    if (skipKey !== 'time' && !itemMatchesTime(item, curTime, nowMs, todayStartMs)) return false;
    if (skipKey !== 'size' && !itemMatchesSize(item, curSize)) return false;
    if (skipKey !== 'preview' && previewOnly && !item.previewable) return false;
    if (!itemMatchesSearch(item, parsed)) return false;
    return true;
  });
}

function getFiltered() {
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' });
  const byTime = (a, b) => (Number(a.sortTimeMs || a.mtimeMs || 0) - Number(b.sortTimeMs || b.mtimeMs || 0)) || ((a.refSeq || 0) - (b.refSeq || 0));
  const out = [...filterItems('')];
  out.sort((a, b) => {
    if (sortMode === 'time_asc') return byTime(a, b) || byName(a, b);
    if (sortMode === 'name_asc') return byName(a, b) || byTime(b, a);
    if (sortMode === 'name_desc') return byName(b, a) || byTime(b, a);
    if (sortMode === 'size_desc') return (Number(b.size || 0) - Number(a.size || 0)) || byName(a, b);
    if (sortMode === 'size_asc') return (Number(a.size || 0) - Number(b.size || 0)) || byName(a, b);
    return byTime(b, a) || byName(a, b);
  });
  return out;
}

function closeModals() {
  lbIdx = -1;
  lbZoomed = false;
  const m = document.getElementById('auxModal');
  if (m) {
    m.querySelectorAll('video,audio').forEach(el => { try { el.pause(); el.removeAttribute('src'); el.load(); } catch {} });
    m.remove();
  }
}

function openMediaModal(item) {
  closeModals();
  const cid = convSel.value;
  let modal = document.getElementById('auxModal');
  if (!modal) {
    modal = document.createElement('div'); modal.id = 'auxModal'; modal.className = 'modal';
    document.body.appendChild(modal);
  }
  modal.replaceChildren();
  const stage = document.createElement('div'); stage.className = 'lb-stage';
  stage.addEventListener('click', e => { if (e.target === stage) closeModals(); });
  const q = item.relPath ? ('&rel=' + encodeURIComponent(item.relPath)) : ('&id=' + encodeURIComponent(item.id));
  const src = CFG.apiBase + '/api/file?cid=' + encodeURIComponent(cid) + q + '&token=' + encodeURIComponent(CFG.token);
  const el = document.createElement(item.mediaType === 'video' ? 'video' : 'audio');
  el.className = 'media-player'; el.controls = true; el.preload = 'metadata'; el.autoplay = true; el.src = src;
  el.addEventListener('click', e => e.stopPropagation());
  stage.appendChild(el); modal.appendChild(stage);
  const bar = document.createElement('div'); bar.className = 'lb-bar';
  const lbl = document.createElement('span'); lbl.textContent = item.name + (item.size ? ' (' + fmtSize(item.size) + ')' : '');
  bar.appendChild(lbl);
  const mk = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
  bar.appendChild(mk(tr('lbJump'), async () => { closeModals(); await doJump(cid, item); }));
  if (item.displayPath) bar.appendChild(mk(tr('pvCopyPath'), () => { void copyText(item.displayPath, tr('copiedPath')); }));
  bar.appendChild(mk(tr('lbFolder'), () => { doReveal(cid, item.id); }));
  bar.appendChild(mk(tr('lbClose'), closeModals));
  modal.appendChild(bar);
}

function renderLightbox(imgList) {
  const cid = convSel.value;
  const item = imgList[lbIdx];
  if (!item) { closeModals(); return; }
  let modal = document.getElementById('auxModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'auxModal';
    modal.className = 'modal';
    document.body.appendChild(modal);
  }
  modal.querySelectorAll('video,audio').forEach(el => { try { el.pause(); el.removeAttribute('src'); el.load(); } catch {} });
  modal.replaceChildren();
  const stage = document.createElement('div');
  stage.className = 'lb-stage';
  stage.addEventListener('click', e => { if (e.target === stage) closeModals(); });
  const q = item.relPath ? ('&rel=' + encodeURIComponent(item.relPath)) : ('&id=' + encodeURIComponent(item.id));
  const src = CFG.apiBase + '/api/file?cid=' + encodeURIComponent(cid) + q + '&token=' + encodeURIComponent(CFG.token);
  const img = document.createElement('img');
  img.className = 'lb-img' + (lbZoomed ? ' zoomed' : '');
  img.src = src;
  img.alt = item.name;
  img.addEventListener('click', e => { e.stopPropagation(); lbZoomed = !lbZoomed; img.className = 'lb-img' + (lbZoomed ? ' zoomed' : ''); });
  stage.appendChild(img);
  modal.appendChild(stage);

  const bar = document.createElement('div');
  bar.className = 'lb-bar';
  const lbl = document.createElement('span');
  lbl.textContent = (lbIdx + 1) + '/' + imgList.length + ' · ' + item.name + (item.size ? ' (' + fmtSize(item.size) + ')' : '');
  bar.appendChild(lbl);
  const mk = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
  bar.appendChild(mk(tr('lbPrev'), () => { lbIdx = (lbIdx - 1 + imgList.length) % imgList.length; renderLightbox(imgList); }));
  bar.appendChild(mk(tr('lbNext'), () => { lbIdx = (lbIdx + 1) % imgList.length; renderLightbox(imgList); }));
  bar.appendChild(mk(tr('lbJump'), async () => { closeModals(); await doJump(cid, item); }));
  bar.appendChild(mk(tr('lbFolder'), () => { doReveal(cid, item.id); }));
  bar.appendChild(mk(tr('lbClose'), closeModals));
  modal.appendChild(bar);
}

function appendHighlighted(parent, text, qLow) {
  if (!qLow) { parent.appendChild(document.createTextNode(text)); return 0; }
  const low = text.toLowerCase();
  let pos = 0, hits = 0;
  while (pos < text.length) {
    const idx = low.indexOf(qLow, pos);
    if (idx < 0) { parent.appendChild(document.createTextNode(text.slice(pos))); break; }
    if (idx > pos) parent.appendChild(document.createTextNode(text.slice(pos, idx)));
    const mk = document.createElement('mark');
    mk.textContent = text.slice(idx, idx + qLow.length);
    parent.appendChild(mk);
    hits += 1;
    pos = idx + qLow.length;
  }
  return hits;
}

function renderPvBody(scrollEl, statEl, fullText, q) {
  scrollEl.replaceChildren();
  const qLow = String(q || '').trim().toLowerCase();
  const lines = fullText.split(/\\r?\\n/);
  if (lines.length > 1500) {
    const pre = document.createElement('pre');
    pre.className = 'pv-pre';
    if (!qLow) { pre.textContent = fullText; statEl.textContent = lines.length + ' lines'; }
    else {
      const m = lines.filter(l => l.toLowerCase().includes(qLow));
      pre.textContent = m.length ? m.join('\\n') : tr('pvNoMatch');
      statEl.textContent = tr('pvMatches', { n: m.length });
    }
    scrollEl.appendChild(pre);
    return;
  }
  let hits = 0;
  for (let i = 0; i < lines.length; i++) {
    if (qLow && !lines[i].toLowerCase().includes(qLow)) continue;
    const row = document.createElement('div'); row.className = 'pv-line';
    const ln = document.createElement('span'); ln.className = 'pv-ln'; ln.textContent = String(i + 1);
    const lt = document.createElement('span'); lt.className = 'pv-lt';
    hits += appendHighlighted(lt, lines[i] || ' ', qLow);
    row.appendChild(ln); row.appendChild(lt); scrollEl.appendChild(row);
  }
  if (qLow && hits === 0) {
    const emp = document.createElement('pre'); emp.className = 'pv-pre'; emp.textContent = tr('pvNoMatch');
    scrollEl.appendChild(emp);
  }
  statEl.textContent = qLow ? tr('pvMatches', { n: hits }) : (lines.length + ' lines');
}

async function openPreview(item) {
  closeModals();
  const cid = convSel.value;
  let modal = document.getElementById('auxModal');
  if (!modal) {
    modal = document.createElement('div'); modal.id = 'auxModal'; modal.className = 'modal';
    modal.addEventListener('click', e => { if (e.target === modal) closeModals(); });
    document.body.appendChild(modal);
  }
  modal.replaceChildren();
  const box = document.createElement('div'); box.className = 'pv-box';
  const hdr = document.createElement('div'); hdr.className = 'pv-hdr';
  const left = document.createElement('div'); left.style.minWidth = '0';
  const nm = document.createElement('div'); nm.style.fontWeight = '600'; nm.textContent = item.name;
  const pth = document.createElement('div'); pth.className = 'folder'; pth.textContent = item.displayPath || item.folderHint || '';
  left.appendChild(nm); left.appendChild(pth); hdr.appendChild(left);

  let fullText = tr('pvLoading');
  const btns = document.createElement('div'); btns.className = 'pv-hdr-btns';
  const mk = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', fn); return b; };
  btns.appendChild(mk(tr('pvCopyBody'), () => { void copyText(fullText, tr('copiedText')); }));
  if (item.displayPath) btns.appendChild(mk(tr('pvCopyPath'), () => { void copyText(item.displayPath, tr('copiedPath')); }));
  btns.appendChild(mk(tr('lbFolder'), () => { doReveal(cid, item.id); }));
  btns.appendChild(mk(tr('lbClose'), closeModals));
  hdr.appendChild(btns);

  const bar = document.createElement('div'); bar.className = 'pv-bar';
  const fInp = document.createElement('input'); fInp.type = 'search'; fInp.className = 'search'; fInp.placeholder = tr('pvFilterPh');
  const stat = document.createElement('span'); stat.className = 'folder';
  bar.appendChild(fInp); bar.appendChild(stat);

  const scrollEl = document.createElement('div'); scrollEl.className = 'pv-scroll';
  const initPre = document.createElement('pre'); initPre.className = 'pv-pre'; initPre.textContent = fullText;
  scrollEl.appendChild(initPre);

  box.appendChild(hdr); box.appendChild(bar); box.appendChild(scrollEl); modal.appendChild(box);
  fInp.addEventListener('input', () => { renderPvBody(scrollEl, stat, fullText, fInp.value); });

  try {
    const r = await fetch(CFG.apiBase + '/api/preview?cid=' + encodeURIComponent(cid) + '&id=' + encodeURIComponent(item.id) + '&token=' + encodeURIComponent(CFG.token));
    const d = await r.json();
    if (d.ok) { fullText = d.text + (d.truncated ? tr('pvTruncated') : ''); renderPvBody(scrollEl, stat, fullText, fInp.value); }
    else { fullText = d.binary ? tr('pvBinary') : (d.error || tr('pvReadFail')); initPre.textContent = fullText; scrollEl.replaceChildren(initPre); }
  } catch {
    fullText = tr('pvLoadFail'); initPre.textContent = fullText; scrollEl.replaceChildren(initPre);
  }
}

function doReveal(cid, id) {
  void fetch(CFG.apiBase + '/api/reveal?token=' + encodeURIComponent(CFG.token), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cid, id })
  });
}

async function doJump(cid, item) {
  try {
    const res = await fetch(CFG.apiBase + '/api/jump?token=' + encodeURIComponent(CFG.token), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cid, item })
    });
    const j = await res.json();
    if (!j.ok) showNotice(j.error || tr('jumpMissing'));
  } catch {
    showNotice(tr('jumpFail'));
  }
}

function updateFilterChrome() {
  const hasMediaAny = curItems.some(x => x.kind === 'media');
  const hasOtherAny = curItems.some(x => x.kind === 'other');
  if (curFilter === 'media' && !hasMediaAny) curFilter = 'all';
  if (curFilter === 'other' && !hasOtherAny) curFilter = 'all';

  const shownCount = getFiltered().length;
  const totalCount = curItems.length;
  const totalActive = activeFilterCount(true, true);
  const panelActive = activeFilterCount(false, false);

  sortBtn.textContent = sortLabel(sortMode);
  filterToggle.textContent = (filtersOpen ? tr('filterCollapse') : tr('filterBtn')) + (panelActive > 0 ? ' (' + panelActive + ')' : '');
  filterToggle.setAttribute('data-open', filtersOpen ? '1' : '0');
  filterToggle.setAttribute('data-active', panelActive > 0 ? '1' : '0');
  filterToggle.setAttribute('aria-expanded', filtersOpen ? 'true' : 'false');
  resetBtn.style.display = totalActive > 0 ? '' : 'none';
  filtersBox.style.display = filtersOpen ? 'flex' : 'none';

  const srcBase = filterItems('source');
  const sCounts = new Map();
  for (const it of srcBase) { const s = String(it.source || ''); if (s) sCounts.set(s, (sCounts.get(s) || 0) + 1); }
  populateStatic(srcSel, [
    ['all', tr('srcAll')],
    ['upload', tr('srcUpload') + ' (' + (sCounts.get('upload') || 0) + ')'],
    ['artifact', tr('srcArtifact') + ' (' + (sCounts.get('artifact') || 0) + ')'],
    ['scratch', tr('srcScratch') + ' (' + (sCounts.get('scratch') || 0) + ')'],
    ['ref', tr('srcRef') + ' (' + (sCounts.get('ref') || 0) + ')']
  ], curSource);
  populateFacet(extSel, tr('extAll'), filterItems('ext'), x => x.ext, v => v, curExt);
  populateFacet(folderSel, tr('folderAll'), filterItems('folder'), x => x.folderHint, folderLabel, curFolder);
  timeSel.value = curTime;
  sizeSel.value = curSize;
  sortSel.value = sortMode;

  const pvCount = filterItems('preview').filter(x => x.previewable).length;
  pvToggle.textContent = tr('previewOnly') + ' (' + pvCount + ')';
  pvToggle.setAttribute('data-active', previewOnly ? '1' : '0');
  fStat.textContent = totalActive > 0
    ? tr('statFiltered', { shown: shownCount, total: totalCount })
    : tr('statTotal', { total: totalCount });

  chipsEl.replaceChildren();
  const chips = [];
  if (curFilter !== 'all') chips.push([tr('chipKind') + ': ' + kindLabel(curFilter), () => { curFilter = 'all'; }]);
  if (curSource !== 'all') chips.push([tr('chipSrc') + ': ' + srcLabel(curSource), () => { curSource = 'all'; }]);
  if (curExt !== 'all') chips.push([tr('chipExt') + ': ' + curExt, () => { curExt = 'all'; }]);
  if (curFolder !== 'all') chips.push([tr('chipFolder') + ': ' + folderLabel(curFolder), () => { curFolder = 'all'; }]);
  if (curTime !== 'all') chips.push([tr('chipTime') + ': ' + timeLabel(curTime), () => { curTime = 'all'; }]);
  if (curSize !== 'all') chips.push([tr('chipSize') + ': ' + sizeLabel(curSize), () => { curSize = 'all'; }]);
  if (previewOnly) chips.push([tr('previewOnly'), () => { previewOnly = false; }]);
  if (curSearch.trim()) chips.push([tr('chipSearch') + ': ' + curSearch.trim(), () => { curSearch = ''; searchInp.value = ''; }]);
  chipsEl.style.display = chips.length ? 'flex' : 'none';
  for (const [label, clearFn] of chips) {
    const ch = document.createElement('button');
    ch.type = 'button';
    ch.className = 'chip';
    ch.title = tr('chipRemoveTip');
    ch.textContent = label + ' ×';
    ch.addEventListener('click', () => { clearFn(); renderItems(); });
    chipsEl.appendChild(ch);
  }
}

function renderItems() {
  updateThemeAttr();
  const cid = convSel.value;
  updateFilterChrome();
  tabsEl.replaceChildren();
  const srcBase = filterItems('kind');
  const counts = {
    all: srcBase.length,
    image: srcBase.filter(x => x.kind === 'image').length,
    media: srcBase.filter(x => x.kind === 'media').length,
    package: srcBase.filter(x => x.kind === 'package').length,
    code: srcBase.filter(x => x.kind === 'code').length,
    doc: srcBase.filter(x => x.kind === 'doc').length,
    other: srcBase.filter(x => x.kind === 'other').length
  };
  const hasMediaAny = curItems.some(x => x.kind === 'media');
  const hasOtherAny = curItems.some(x => x.kind === 'other');
  const defs = [['all','tabAll'],['image','tabImage'],['package','tabPackage'],['code','tabCode'],['doc','tabDoc']];
  if (hasMediaAny || counts.media > 0) defs.splice(2, 0, ['media','tabMedia']);
  if (hasOtherAny || counts.other > 0) defs.push(['other','tabOther']);
  for (const [k, tk] of defs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab';
    b.setAttribute('data-active', curFilter === k ? '1' : '0');
    b.textContent = tr(tk) + ' (' + counts[k] + ')';
    b.addEventListener('click', () => { curFilter = k; renderItems(); });
    tabsEl.appendChild(b);
  }

  grid.replaceChildren();
  const shown = getFiltered();
  if (!shown.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    const hasF = activeFilterCount(true, true) > 0 && curItems.length > 0;
    e.textContent = hasF ? tr('emptyFiltered') : tr('empty');
    if (hasF) {
      const br = document.createElement('br');
      const rb = document.createElement('button');
      rb.type = 'button';
      rb.className = 'empty-btn';
      rb.textContent = tr('resetAllBtn');
      rb.addEventListener('click', resetAllFilters);
      e.appendChild(br);
      e.appendChild(rb);
    }
    grid.appendChild(e);
    return;
  }
  const imgList = shown.filter(x => x.kind === 'image');
  for (const item of shown) {
    const card = document.createElement('div');
    card.className = 'card';
    if (item.kind === 'image') {
      const wrap = document.createElement('div'); wrap.className = 'thumb-wrap';
      const img = document.createElement('img');
      img.className = 'thumb';
      const q = item.relPath ? ('&rel=' + encodeURIComponent(item.relPath)) : ('&id=' + encodeURIComponent(item.id));
      img.src = CFG.apiBase + '/api/file?cid=' + encodeURIComponent(cid) + q + '&token=' + encodeURIComponent(CFG.token);
      img.alt = item.name;
      wrap.addEventListener('click', () => {
        lbIdx = Math.max(0, imgList.findIndex(x => x.id === item.id));
        lbZoomed = false;
        renderLightbox(imgList);
      });
      const tag = document.createElement('span'); tag.className = 'tag ' + (item.source || ''); tag.textContent = srcLabel(item.source);
      wrap.appendChild(img); wrap.appendChild(tag); card.appendChild(wrap);
    } else {
      const box = document.createElement('div'); box.className = 'fbadge';
      const tag = document.createElement('span'); tag.className = 'tag ' + (item.source || ''); tag.textContent = srcLabel(item.source);
      const ext = document.createElement('span');
      ext.className = 'ext ' + (item.kind || '');
      ext.textContent = item.ext || 'FILE';
      const fld = document.createElement('div'); fld.className = 'folder'; fld.textContent = folderLabel(item.folderHint || '');
      box.appendChild(tag); box.appendChild(ext); box.appendChild(fld);
      box.addEventListener('click', () => {
        if (item.kind === 'media') openMediaModal(item);
        else if (item.previewable) void openPreview(item);
        else doReveal(cid, item.id);
      });
      card.appendChild(box);
    }

    const meta = document.createElement('div'); meta.className = 'meta';
    const nm = document.createElement('div'); nm.className = 'name'; nm.title = item.displayPath || item.name; nm.textContent = item.name;
    const sub = document.createElement('div'); sub.className = 'sub';
    const st = document.createElement('span'); st.textContent = fmtTime(item.sortTimeMs || item.mtimeMs) || '-';
    const sz = document.createElement('span'); sz.textContent = fmtSize(item.size) || '';
    sub.appendChild(st); sub.appendChild(sz); meta.appendChild(nm); meta.appendChild(sub); card.appendChild(meta);

    const acts = document.createElement('div'); acts.className = 'acts';
    const mkAct = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', fn); return b; };
    acts.appendChild(mkAct(tr('jump'), () => { void doJump(cid, item); }));
    if (item.kind === 'media') acts.appendChild(mkAct(tr('play'), () => { openMediaModal(item); }));
    if (item.previewable) acts.appendChild(mkAct(tr('view'), () => { void openPreview(item); }));
    if (item.displayPath || item.relPath) acts.appendChild(mkAct(tr('path'), () => { void copyText(item.displayPath || item.relPath || item.name, tr('copiedPath')); }));
    acts.appendChild(mkAct(tr('folder'), () => { doReveal(cid, item.id); }));
    card.appendChild(acts);
    grid.appendChild(card);
  }
}

function isEditableTarget(el) {
  if (!el) return false;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName || '')) return true;
  return Boolean(el.isContentEditable || el.closest?.('[contenteditable="true"]'));
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModals(); return; }
  if (!document.getElementById('auxModal') && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableTarget(e.target)) {
    e.preventDefault();
    searchInp.focus();
    return;
  }
  if (lbIdx >= 0 && !isEditableTarget(e.target)) {
    const imgList = getFiltered().filter(x => x.kind === 'image');
    if (e.key === 'ArrowLeft' && imgList.length) { lbIdx = (lbIdx - 1 + imgList.length) % imgList.length; renderLightbox(imgList); }
    if (e.key === 'ArrowRight' && imgList.length) { lbIdx = (lbIdx + 1) % imgList.length; renderLightbox(imgList); }
  }
});

langBtn.addEventListener('click', () => {
  curLang = curLang === 'zh' ? 'en' : 'zh';
  try { localStorage.setItem(LANG_KEY, curLang); } catch {}
  applyChromeLabels();
  renderConvOptions();
  renderItems();
});
sortBtn.addEventListener('click', flipSortDirection);
filterToggle.addEventListener('click', () => {
  filtersOpen = !filtersOpen;
  try { localStorage.setItem(FILTERS_OPEN_KEY, filtersOpen ? '1' : '0'); } catch {}
  updateFilterChrome();
});
resetBtn.addEventListener('click', resetAllFilters);
srcSel.addEventListener('change', () => { curSource = srcSel.value; renderItems(); });
extSel.addEventListener('change', () => { curExt = extSel.value; renderItems(); });
folderSel.addEventListener('change', () => { curFolder = folderSel.value; renderItems(); });
timeSel.addEventListener('change', () => { curTime = timeSel.value; renderItems(); });
sizeSel.addEventListener('change', () => { curSize = sizeSel.value; renderItems(); });
sortSel.addEventListener('change', () => { sortMode = sortSel.value; renderItems(); });
pvToggle.addEventListener('click', () => { previewOnly = !previewOnly; renderItems(); });
searchInp.addEventListener('input', () => { curSearch = searchInp.value; renderItems(); });
convSel.addEventListener('change', () => { void loadItems(); });
refreshBtn.addEventListener('click', () => { void loadConvs(); });

updateThemeAttr();
applyChromeLabels();
void loadConvs();
</script>
</body>
</html>`;
}

if (IS_DIRECT_RUN) {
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
}

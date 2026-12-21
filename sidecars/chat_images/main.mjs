import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, watch, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerAuxPane } from './lib/aux-pane.mjs';
import { createCdpInjector, readDebugPort } from './lib/cdp.mjs';
import { createDragFiles } from './lib/drag-files.mjs';
import {
  extractConversationTitle,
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
  const dragFiles = createDragFiles();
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
        const cid = (url.searchParams.get('cid') || '').trim();
        const conversations = listRecentImageConversations();
        // The active conversation may be new or older than the recent-file limit.
        const current = isValidCid(cid) && !conversations.some(c => c.cid === cid)
          ? { cid, title: extractConversationTitle(cid) } : null;
        const entries = current ? [...conversations, current] : conversations;
        const cdp = getCdp();
        try {
          const live = await cdp?.conversationTitles?.(entries.map(c => c.cid), cid);
          for (const entry of entries) entry.title = live?.get(entry.cid) || entry.title;
        } catch { /* Keep local names when the chat window is unavailable. */ }
        sendJson(res, 200, { ok: true, conversations, current, cdpConnected: Boolean(cdp?.isConnected?.()) }, origin);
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

      if (req.method === 'POST' && (url.pathname === '/api/drag-start' || url.pathname === '/api/drag-file')) {
        const body = await readJsonBody(req).catch(() => null);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          sendJson(res, 400, { ok: false, error: 'Invalid body' }, origin);
          return;
        }
        const start = url.pathname === '/api/drag-start';
        const result = start ? dragFiles.start(body) : dragFiles.resolve(body);
        if (!result) sendJson(res, 404, { ok: false, error: 'File unavailable' }, origin);
        else sendJson(res, 200, { ok: true, [start ? 'ticket' : 'file']: result }, origin);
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

if (IS_DIRECT_RUN) {
  let cdpInjector = null;
  const { server: apiServer, port: apiPort } = await startLocalApiServer(() => cdpInjector);
  const apiBase = `http://127.0.0.1:${apiPort}`;

  cdpInjector = createCdpInjector({ apiBase, token: API_TOKEN, version: VERSION });
  cdpInjector.start();

  if (IS_MANAGED_SIDECAR) {
    try {
      const { SidecarApp, Response } = await import('sidecar_sdk');
      const app = new SidecarApp();
      registerAuxPane(app, { Response, apiBase, token: API_TOKEN, version: VERSION });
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
        if (!filename || !/\.(?:mjs|js|css|json)$/i.test(String(filename))) return;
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

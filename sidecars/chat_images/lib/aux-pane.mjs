import { randomBytes, timingSafeEqual } from 'node:crypto';
import { buildInjectScript, wallStyles } from './ui-inject.mjs';

function page(key) {
  return `<!doctype html>
<html lang="zh-CN" class="ptmod-ci-document">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>会话文件墙</title>
<link rel="stylesheet" href="/wall.css">
<script src="/preload.js"></script>
<script defer src="/wall.js"></script>
</head>
<body>
<div id="ptmod-ci-boot" role="status" data-key="${key}">
  正在加载会话文件墙… <a href="./">重新加载</a>
</div>
</body>
</html>`;
}

// The host webview can restrict connections to its own origin. Register only
// the wall's known endpoints with the SDK. Keep the loopback token server-side.
export function registerAuxPane(app, { Response, apiBase, token, version }) {
  const key = randomBytes(24).toString('hex');
  const script = buildInjectScript({ apiBase: '', token: '', version, pane: true });
  const noStore = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const send = (body, contentType, status = 200, headers = {}) => new Response(body, {
    status, contentType, headers: { ...noStore, 'Content-Type': contentType, ...headers }
  });
  const json = (status, error) => send(JSON.stringify({ ok: false, error }), 'application/json; charset=utf-8', status);
  app.page('/', () => send(page(key), 'text/html; charset=utf-8'));
  app.api('/wall.css', () => send(wallStyles, 'text/css; charset=utf-8'), 'GET');
  app.api('/wall.js', () => send(script, 'application/javascript; charset=utf-8'), 'GET');

  const register = (name, method, fields) => {
    const path = '/api/' + name;
    app.api(path, async (data, req) => {
      const provided = Buffer.from(String(data?.wallKey || ''));
      if (provided.length !== key.length || !timingSafeEqual(provided, Buffer.from(key))) {
        return json(401, 'Unauthorized');
      }
      const url = new URL(path, apiBase);
      url.searchParams.set('token', token);
      const options = { method, redirect: 'error', headers: {}, signal: AbortSignal.timeout(20000) };
      if (method === 'POST') {
        const body = {};
        for (const k of fields) if (data[k] != null) body[k] = data[k];
        options.body = JSON.stringify(body);
        options.headers['Content-Type'] = 'application/json';
      } else {
        for (const k of fields) if (data[k] != null) url.searchParams.set(k, data[k]);
      }
      const file = name === 'file';
      const range = req?.headers?.range || req?.headers?.get?.('range');
      if (file && range) {
        // SDK responses are buffered. Bound open-ended playback requests.
        const open = /^bytes=(\d+)-$/i.exec(range);
        options.headers.Range = open ? range + (Number(open[1]) + 4 * 1024 * 1024 - 1) : range;
      }
      try {
        const result = await fetch(url, options);
        const headers = {};
        if (file) {
          headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
          for (const field of ['Content-Range', 'Accept-Ranges', 'Content-Length']) {
            if (result.headers.has(field)) headers[field] = result.headers.get(field);
          }
        }
        const type = result.headers.get('content-type') || 'application/octet-stream';
        const body = file ? Buffer.from(await result.arrayBuffer()) : await result.text();
        return send(body, type, result.status, headers);
      } catch {
        return json(502, 'File service unavailable');
      }
    }, method);
  };
  register('conversations', 'GET', ['cid']);
  register('resources', 'GET', ['cid', 'fresh']);
  register('preview', 'GET', ['cid', 'id']);
  register('file', 'GET', ['cid', 'id', 'rel']);
  register('drag-start', 'POST', ['cid', 'id']);
  register('reveal', 'POST', ['cid', 'id', 'relPath']);
  register('jump', 'POST', ['cid', 'item']);
}

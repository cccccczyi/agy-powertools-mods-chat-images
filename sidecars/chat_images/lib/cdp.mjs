import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { buildInjectScript } from './ui-inject.mjs';

export function resolveDevToolsPortFile(env = process.env, home = homedir(), platform = process.platform) {
  if (env.AGY_DEVTOOLS_PORT_FILE) return env.AGY_DEVTOOLS_PORT_FILE;
  if (platform === 'win32') {
    return join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'Antigravity', 'DevToolsActivePort');
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort');
  }
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'Antigravity', 'DevToolsActivePort');
}

export function readDebugPort() {
  const portFile = resolveDevToolsPortFile();
  if (!existsSync(portFile)) return 0;
  try {
    const lines = readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
    const port = Number(lines[0]);
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : 0;
  } catch {
    return 0;
  }
}

function fetchJson(url, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { agent: false, timeout: timeoutMs }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); }
        catch (err) { reject(err); }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
  });
}

function evalOnTarget(wsUrl, expression, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { ws.close(); } catch {}
      reject(new Error('cdp eval timeout'));
    }, timeoutMs);

    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression, returnByValue: true, awaitPromise: false }
      }));
    });
    ws.addEventListener('message', event => {
      if (settled) return;
      try {
        const msg = JSON.parse(String(event.data || '{}'));
        if (msg.id === 1) {
          settled = true;
          clearTimeout(timer);
          try { ws.close(); } catch {}
          resolve(msg.result?.result?.value);
        }
      } catch {}
    });
    ws.addEventListener('error', err => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

export function isChatTargetUrl(url) {
  return /^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/c\//i.test(String(url || ''));
}

function chatPages(targets) {
  return Array.isArray(targets) ? targets.filter(
    t => t?.type === 'page' && t.webSocketDebuggerUrl && isChatTargetUrl(t.url)
  ) : [];
}

// Runs in the chat window. Only return names for the requested conversation IDs.
export function readChatTitles(ids) {
  const wanted = new Set(ids);
  const titles = Object.create(null);
  const put = (id, name) => {
    if (!wanted.has(id) || typeof name !== 'string') return;
    const title = name.trim();
    if (!title || title === id) return;
    titles[id] = title;
    wanted.delete(id);
  };
  const adapter = globalThis.__agyNativeAdapter;
  try {
    const directory = adapter?.conversationDirectory?.()?.byId;
    for (const id of wanted) put(id, directory?.[id]?.title);
  } catch {}
  // A visible row also works when Powertools is absent or still starting.
  if (wanted.size) {
    const rows = document.querySelectorAll('[data-testid="conversation-row-sidebar"][data-cascade-id], .agy-sidebar-row');
    for (const row of rows) {
      const id = row.dataset.cascadeId || row.querySelector('a[href^="/c/"]')?.getAttribute('href')?.split(/[/?#]/)[2];
      if (!wanted.has(id) || row.querySelector('[data-testid="inline-edit-input"]')) continue;
      for (const span of row.querySelectorAll('span.truncate')) {
        if (!span.closest('.text-muted-foreground, [data-agy-powertools-root], [data-testid="subagent-node"]')) {
          put(id, span.textContent);
          if (!wanted.has(id)) break;
        }
      }
    }
  }
  try {
    const summaries = wanted.size && adapter?.store?.()?.getState?.()?.trajectorySummaries?.summaries;
    for (const id of wanted) {
      const entry = summaries?.[id];
      put(id, entry?.annotations?.title);
      put(id, entry?.summary);
    }
  } catch {}
  return titles;
}

export function createCdpInjector({ apiBase, token, version = '1.2.3' }) {
  let timer = null;
  let running = false;
  let inFlight = false;
  let lastConnected = false;

  const tick = async () => {
    if (!running || inFlight) return;
    inFlight = true;
    try {
      const port = readDebugPort();
      if (!port) {
        lastConnected = false;
        return;
      }
      const targets = await fetchJson(`http://127.0.0.1:${port}/json/list`);
      if (!Array.isArray(targets)) return;
      lastConnected = true;
      const expr = buildInjectScript({ apiBase, token, version });
      for (const page of chatPages(targets)) {
        try {
          await evalOnTarget(page.webSocketDebuggerUrl, expr);
        } catch {}
      }
    } catch {
      lastConnected = false;
    } finally {
      inFlight = false;
    }
  };

  return {
    start() {
      if (running) return;
      running = true;
      void tick();
      timer = setInterval(() => { void tick(); }, 2500);
      timer.unref?.();
    },
    stop() {
      running = false;
      if (timer) clearInterval(timer);
      timer = null;
    },
    isConnected() {
      return lastConnected;
    },
    async conversationTitles(ids, currentCid) {
      const port = readDebugPort();
      const titles = new Map();
      if (!port || !ids.length) return titles;
      const targets = await fetchJson('http://127.0.0.1:' + port + '/json/list', 700).catch(() => []);
      const pages = chatPages(targets);
      const matches = page => new URL(page.url).pathname.split('/')[2] === currentCid;
      pages.sort((a, b) => Number(matches(b)) - Number(matches(a)));
      const expression = '(' + readChatTitles.toString() + ')(' + JSON.stringify(ids) + ')';
      const results = await Promise.all(pages.map(page =>
        evalOnTarget(page.webSocketDebuggerUrl, expression, 800).catch(() => null)
      ));
      for (const result of results) {
        for (const id of ids) {
          const title = result?.[id];
          if (!titles.has(id) && typeof title === 'string' && title.trim()) titles.set(id, title.trim());
        }
      }
      return titles;
    },
    async jumpToImage(cid, item) {
      const port = readDebugPort();
      if (!port) return { ok: false, error: '未检测到本地调试端口' };
      const targets = await fetchJson(`http://127.0.0.1:${port}/json/list`).catch(() => []);
      const page = Array.isArray(targets)
        ? targets.find(t => t && t.type === 'page' && t.webSocketDebuggerUrl && String(t.url || '').includes(`/c/${cid}`))
        : null;
      if (!page) return { ok: false, error: '未找到该会话的打开窗口' };
      const payload = JSON.stringify(item || {});
      const ok = await evalOnTarget(
        page.webSocketDebuggerUrl,
        `Boolean(window.__ptmodChatImagesState?.scrollToItem?.(${payload}))`
      ).catch(() => false);
      return { ok: Boolean(ok), error: ok ? '' : '该历史图片当前未挂载在页面 DOM 中' };
    }
  };
}

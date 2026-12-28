import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { buildInjectScript } from './ui-inject.mjs';
import { PLUGIN_VERSION } from './shared-ui.mjs';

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

export function buildMountProbeScript({ apiBase, token, version = PLUGIN_VERSION }) {
  const cfg = JSON.stringify({ apiBase, token, version });
  return `(()=>{const c=${cfg},s=window.__ptmodChatImagesState;if(s&&s.active&&s.apiBase===c.apiBase&&s.token===c.token&&s.version===c.version){if(typeof s.ensureMounted==='function')s.ensureMounted();return'ok';}return'need';})()`;
}

export function createCdpInjector({ apiBase, token, version = PLUGIN_VERSION }) {
  let timer = null;
  let running = false;
  let inFlight = false;
  let lastConnected = false;
  let cachedProbeScript = '';
  let cachedInjectScript = '';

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
      const chatPages = targets.filter(
        t => t && t.type === 'page' && t.webSocketDebuggerUrl && isChatTargetUrl(t.url)
      );
      if (!chatPages.length) return;
      if (!cachedProbeScript) {
        cachedProbeScript = buildMountProbeScript({ apiBase, token, version });
      }
      for (const page of chatPages) {
        try {
          const probe = await evalOnTarget(page.webSocketDebuggerUrl, cachedProbeScript);
          if (probe === 'ok') continue;
          if (!cachedInjectScript) {
            cachedInjectScript = buildInjectScript({ apiBase, token, version });
          }
          await evalOnTarget(page.webSocketDebuggerUrl, cachedInjectScript);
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

import { spawn } from 'node:child_process';
import { existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, closeSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp|svg|ico|avif)$/i;
const PACKAGE_EXT_RE = /\.(?:exe|msi|msix|apk|xapk|aab|ipa|dmg|pkg|deb|rpm|appimage|zip|7z|rar|tar|gz|tgz|bz2|xz|zst|asar|vsix|crx|whl|jar|war|iso)$/i;
const CODE_EXT_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|pyw|go|rs|java|kt|kts|c|cc|cpp|cxx|h|hpp|cs|php|rb|swift|dart|lua|sh|bash|zsh|fish|ps1|psm1|psd1|cmd|bat|sql|html|htm|css|scss|sass|less|vue|svelte|astro|json|jsonc|jsonl|yaml|yml|toml|xml|ini|conf|cfg|properties|gradle|cmake|makefile|dockerfile|proto|graphql|gql|prisma)$/i;
const DOC_EXT_RE = /\.(?:md|mdx|txt|log|csv|tsv|pdf|doc|docx|xls|xlsx|ppt|pptx|rtf|odt|epub)$/i;

const SKIP_DIRS = new Set([
  '.system_generated',
  'browser_sandbox',
  'node_modules',
  '.git',
  'extracted',
  '__pycache__',
  '.venv',
  'venv'
]);

const MIME_MAP = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif'
};

const MAX_CACHE_ENTRIES = 64;
const RESOURCE_CACHE_TTL_MS = 2500;
const transcriptRefCache = new Map();
const resourceScanCache = new Map();

function setBoundedCache(map, key, value) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
}

export function getAppDataDir(env = process.env, home = homedir()) {
  if (env.ANTIGRAVITY_APP_DATA_DIR) return resolve(env.ANTIGRAVITY_APP_DATA_DIR);
  return join(home, '.gemini', 'antigravity');
}

export function getBrainDir(env = process.env, home = homedir()) {
  return join(getAppDataDir(env, home), 'brain');
}

export function isValidCid(cid) {
  return typeof cid === 'string' && CID_RE.test(cid.trim());
}

export function getMimeType(filePath) {
  return MIME_MAP[extname(String(filePath)).toLowerCase()] || 'application/octet-stream';
}

export function classifyResourceKind(filePath) {
  const name = basename(String(filePath || ''));
  if (IMAGE_EXT_RE.test(name)) return 'image';
  if (PACKAGE_EXT_RE.test(name)) return 'package';
  if (CODE_EXT_RE.test(name)) return 'code';
  if (DOC_EXT_RE.test(name)) return 'doc';
  return 'other';
}

function isTextPreviewable(kind, filePath) {
  if (kind === 'code') return true;
  if (kind === 'doc') return /\.(?:md|mdx|txt|log|csv|tsv)$/i.test(String(filePath || ''));
  return false;
}

function isInsideRoot(realRoot, realTarget, platform = process.platform) {
  const rootCmp = platform === 'win32' ? realRoot.toLowerCase() : realRoot;
  const targetCmp = platform === 'win32' ? realTarget.toLowerCase() : realTarget;
  if (rootCmp === targetCmp) return false;
  const rel = relative(rootCmp, targetCmp);
  return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel);
}

export function resolveSafeConversationDir(cid, opts = {}) {
  if (!isValidCid(cid)) return '';
  const brainDir = getBrainDir(opts.env, opts.home);
  if (!existsSync(brainDir)) return '';
  let realBrain;
  try { realBrain = realpathSync(brainDir); } catch { return ''; }
  const candidate = join(realBrain, cid.trim());
  if (!existsSync(candidate)) return '';
  let st;
  try { st = lstatSync(candidate); } catch { return ''; }
  if (st.isSymbolicLink() || !st.isDirectory()) return '';
  let realConv;
  try { realConv = realpathSync(candidate); } catch { return ''; }
  return isInsideRoot(realBrain, realConv) ? realConv : '';
}

export function resolveSafeImageFile(cid, relPath, opts = {}) {
  const realConv = resolveSafeConversationDir(cid, opts);
  if (!realConv || typeof relPath !== 'string') return '';
  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0')) return '';
  const segments = cleaned.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some(s => s === '.' || s === '..')) return '';
  if (!IMAGE_EXT_RE.test(segments[segments.length - 1])) return '';

  let cursor = realConv;
  for (let i = 0; i < segments.length; i++) {
    cursor = join(cursor, segments[i]);
    let st;
    try { st = lstatSync(cursor); } catch { return ''; }
    if (st.isSymbolicLink()) return '';
    if (i < segments.length - 1) {
      if (!st.isDirectory()) return '';
    } else if (!st.isFile()) {
      return '';
    }
  }
  let realFile;
  try { realFile = realpathSync(cursor); } catch { return ''; }
  return isInsideRoot(realConv, realFile) ? realFile : '';
}

function normalizePathKey(p, platform = process.platform) {
  const resolved = resolve(p);
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function formatFolderHint(absPath, realConv) {
  if (realConv && isInsideRoot(realConv, absPath)) {
    const rel = relative(realConv, absPath).replace(/\\/g, '/');
    const dir = dirname(rel);
    return dir === '.' ? '会话根目录' : dir;
  }
  const parent = dirname(absPath).replace(/\\/g, '/');
  const parts = parent.split('/').filter(Boolean);
  return parts.length <= 2 ? parent : '.../' + parts.slice(-2).join('/');
}

function shouldSkipPath(absPath) {
  const norm = absPath.replace(/\\/g, '/').toLowerCase();
  if (norm.includes('/.system_generated/')) return true;
  if (norm.includes('/browser_sandbox/')) return true;
  if (norm.includes('/node_modules/')) return true;
  if (norm.includes('/.git/')) return true;
  if (norm.includes('/.gemini/antigravity/builtin/')) return true;
  if (norm.includes('/scratch/') && norm.includes('/extracted/')) return true;
  if (/^[a-z]:\/windows\//i.test(norm) || /^[a-z]:\/program files(?: \(x86\))?\//i.test(norm)) return true;
  const base = basename(absPath).toLowerCase();
  if (base === 'sidecar.pid' || base.endsWith('.metadata.json') || base.includes('.resolved')) return true;
  return false;
}

function tryResolveLocalRef(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let candidate = raw.trim();
  if ((candidate.startsWith('"') && candidate.endsWith('"')) || (candidate.startsWith("'") && candidate.endsWith("'"))) {
    try { candidate = JSON.parse(candidate); } catch {}
  }
  candidate = String(candidate || '').trim().replace(/^['"`(<[]+|['"`>)\],.;:]+$/g, '');
  if (!candidate || candidate.length > 360) return '';
  if (/^file:\/\//i.test(candidate)) {
    try {
      const noHash = candidate.split('#')[0].split('?')[0];
      candidate = fileURLToPath(noHash);
    } catch { return ''; }
  }
  if (!isAbsolute(candidate)) return '';
  if (shouldSkipPath(candidate)) return '';
  try {
    const st = lstatSync(candidate);
    if (st.isSymbolicLink() || !st.isFile()) return '';
    return realpathSync(candidate);
  } catch {
    return '';
  }
}

export function extractTranscriptFileRefs(cid, opts = {}) {
  const realConv = resolveSafeConversationDir(cid, opts);
  if (!realConv) return [];
  const logPath = join(realConv, '.system_generated', 'logs', 'transcript.jsonl');
  if (!existsSync(logPath)) return [];

  let st;
  try {
    st = statSync(logPath);
    if (st.size > 16 * 1024 * 1024) return [];
  } catch {
    return [];
  }

  const sig = `${Math.round(st.mtimeMs)}:${st.size}`;
  const cached = transcriptRefCache.get(realConv);
  if (cached && cached.sig === sig) {
    return cached.refs;
  }

  let text = '';
  try { text = readFileSync(logPath, 'utf8'); } catch { return []; }

  const found = [];
  const seen = new Set();
  const addRef = raw => {
    const abs = tryResolveLocalRef(raw);
    if (!abs) return;
    const key = normalizePathKey(abs);
    if (seen.has(key)) return;
    seen.add(key);
    found.push(abs);
  };

  const scanTextForLinks = str => {
    if (!str || typeof str !== 'string') return;
    for (const m of str.matchAll(/file:\/\/\/[^\s"'`<>()\]]+/gi)) {
      addRef(m[0]);
    }
    for (const m of str.matchAll(/(?:[A-Za-z]:[/\\][^\s"'`<>|*?\r\n]+?\.[A-Za-z0-9]{1,10})/g)) {
      addRef(m[0].replace(/\\\\/g, '\\'));
    }
  };

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    if (obj.type === 'PLANNER_RESPONSE') {
      scanTextForLinks(obj.content);
      if (Array.isArray(obj.tool_calls)) {
        for (const tc of obj.tool_calls) {
          const args = tc?.args || {};
          if (args.Path) addRef(String(args.Path));
          if (args.TargetFile) addRef(String(args.TargetFile));
        }
      }
    } else if (obj.type === 'USER_INPUT') {
      scanTextForLinks(obj.content);
    }
  }

  setBoundedCache(transcriptRefCache, realConv, { sig, refs: found });
  return found;
}

export function scanConversationResources(cid, opts = {}) {
  const realConv = resolveSafeConversationDir(cid, opts);
  if (!realConv) return [];

  const includeRefs = opts.includeRefs !== false;
  const cacheKey = `${realConv}|refs:${includeRefs ? '1' : '0'}`;
  const now = Date.now();
  if (!opts.forceFresh) {
    const hit = resourceScanCache.get(cacheKey);
    if (hit && now - hit.at < RESOURCE_CACHE_TTL_MS) {
      return hit.items;
    }
  }

  const items = [];
  const seenAbs = new Set();

  const pushFile = (abs, source, relPath = '') => {
    const key = normalizePathKey(abs);
    if (seenAbs.has(key)) return;
    let st;
    try { st = statSync(abs); } catch { return; }
    if (!st.isFile()) return;
    const name = basename(abs);
    const kind = classifyResourceKind(name);
    if (kind === 'other' && source === 'ref') return;
    if (name.startsWith('.') && source !== 'upload') return;
    if (name.endsWith('.metadata.json') || name.includes('.resolved')) return;

    seenAbs.add(key);
    items.push({
      id: relPath || key,
      name,
      ext: extname(name).replace(/^\./, '').toUpperCase() || 'FILE',
      kind,
      source,
      relPath,
      absPath: abs,
      folderHint: formatFolderHint(abs, realConv),
      previewable: isTextPreviewable(kind, name),
      size: st.size,
      mtimeMs: Math.round(st.mtimeMs)
    });
  };

  const walk = (dir, relPrefix, depth) => {
    if (depth > 3) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (ent.isSymbolicLink()) continue;
      const abs = join(dir, ent.name);
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name)) continue;
        if (rel === 'scratch' || relPrefix === 'scratch') {
          if (relPrefix === 'scratch') continue;
          walk(abs, rel, depth + 1);
          continue;
        }
        walk(abs, rel, depth + 1);
      } else if (ent.isFile()) {
        const isUpload = rel === '.user_uploaded' || rel.startsWith('.user_uploaded/');
        const isScratch = rel === 'scratch' || rel.startsWith('scratch/');
        pushFile(abs, isUpload ? 'upload' : (isScratch ? 'scratch' : 'artifact'), rel);
      }
    }
  };
  walk(realConv, '', 0);

  if (includeRefs) {
    const refs = extractTranscriptFileRefs(cid, opts);
    for (const abs of refs) {
      pushFile(abs, 'ref', '');
    }
  }

  items.sort((a, b) => a.mtimeMs - b.mtimeMs || a.name.localeCompare(b.name));
  let uploadIdx = 0;
  let artifactIdx = 0;
  for (const item of items) {
    if (item.source === 'upload') item.sourceIndex = uploadIdx++;
    else if (item.source === 'artifact') item.sourceIndex = artifactIdx++;
  }

  setBoundedCache(resourceScanCache, cacheKey, { at: now, items });
  return items;
}

export function resolveAuthorizedResource(cid, idOrRel, opts = {}) {
  if (!isValidCid(cid) || typeof idOrRel !== 'string' || !idOrRel) return null;
  const items = scanConversationResources(cid, opts);
  const found = items.find(it => it.id === idOrRel || (it.relPath && it.relPath === idOrRel) || it.absPath === idOrRel);
  if (!found || !found.absPath || !existsSync(found.absPath)) return null;
  return found;
}

export function readSafeTextPreview(absPath, maxBytes = 256 * 1024) {
  try {
    const st = statSync(absPath);
    if (!st.isFile()) return { ok: false, error: '不是有效文件' };
    const readLen = Math.min(st.size, maxBytes);
    const fd = openSync(absPath, 'r');
    const buf = Buffer.alloc(readLen);
    try {
      readSync(fd, buf, 0, readLen, 0);
    } finally {
      closeSync(fd);
    }
    const text = buf.toString('utf8');
    return {
      ok: true,
      text,
      truncated: st.size > maxBytes,
      size: st.size
    };
  } catch (err) {
    return { ok: false, error: err?.message || '读取失败' };
  }
}

export function scanConversationImages(cid, opts = {}) {
  return scanConversationResources(cid, { ...opts, includeRefs: false }).filter(x => x.kind === 'image');
}

export function listRecentImageConversations({ limit = 24, env = process.env, home = homedir() } = {}) {
  const brainDir = getBrainDir(env, home);
  if (!existsSync(brainDir)) return [];
  let entries;
  try { entries = readdirSync(brainDir, { withFileTypes: true }); } catch { return []; }

  const candidates = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.isSymbolicLink() || !isValidCid(ent.name)) continue;
    const convPath = join(brainDir, ent.name);
    let mtimeMs = 0;
    try { mtimeMs = statSync(convPath).mtimeMs; } catch { continue; }
    const logPath = join(convPath, '.system_generated', 'logs', 'transcript.jsonl');
    try { mtimeMs = Math.max(mtimeMs, statSync(logPath).mtimeMs); } catch {}
    const upPath = join(convPath, '.user_uploaded');
    try { mtimeMs = Math.max(mtimeMs, statSync(upPath).mtimeMs); } catch {}
    candidates.push({ cid: ent.name, mtimeMs: Math.round(mtimeMs) });
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const out = [];
  const maxInspect = Math.min(candidates.length, limit * 2);
  for (let i = 0; i < maxInspect && out.length < limit; i++) {
    const c = candidates[i];
    const res = scanConversationResources(c.cid, { env, home, includeRefs: true });
    if (res.length === 0) continue;
    const latestMtime = res.reduce((m, x) => Math.max(m, x.mtimeMs), c.mtimeMs);
    out.push({
      cid: c.cid,
      count: res.length,
      imageCount: res.filter(x => x.kind === 'image').length,
      packageCount: res.filter(x => x.kind === 'package').length,
      codeCount: res.filter(x => x.kind === 'code').length,
      docCount: res.filter(x => x.kind === 'doc').length,
      otherCount: res.filter(x => x.kind === 'other').length,
      latestMtime
    });
  }
  out.sort((a, b) => b.latestMtime - a.latestMtime);
  return out;
}

export function revealFileInManager(absPath, platform = process.platform) {
  if (!absPath || !existsSync(absPath)) return { ok: false, error: '文件不存在' };
  try {
    if (platform === 'win32') {
      const child = spawn('explorer.exe', [`/select,${absPath}`], {
        shell: false,
        detached: true,
        windowsHide: false,
        stdio: 'ignore'
      });
      child.unref();
      return { ok: true };
    }
    if (platform === 'darwin') {
      const child = spawn('open', ['-R', absPath], { shell: false, detached: true, stdio: 'ignore' });
      child.unref();
      return { ok: true };
    }
    const child = spawn('xdg-open', [dirname(absPath)], { shell: false, detached: true, stdio: 'ignore' });
    child.unref();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export function sanitizeBaseName(p) {
  return basename(String(p || ''));
}

import { spawn } from 'node:child_process';
import { existsSync, lstatSync, openSync, readdirSync, readSync, closeSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp|svg|ico|avif|apng|jfif|cur)$/i;
const VIDEO_EXT_RE = /\.(?:mp4|webm|mov|mkv|avi|flv|m4v)$/i;
const AUDIO_EXT_RE = /\.(?:mp3|wav|ogg|flac|m4a|aac|opus)$/i;
const MEDIA_EXT_RE = /\.(?:mp4|webm|mov|mkv|avi|flv|m4v|mp3|wav|ogg|flac|m4a|aac|opus)$/i;
const PACKAGE_EXT_RE = /\.(?:exe|msi|msix|msixbundle|appx|appxbundle|apk|xapk|apks|aab|ipa|dmg|pkg|deb|rpm|appimage|zip|7z|rar|tar|gz|tgz|bz2|xz|zst|lz4|lzma|cab|nupkg|xpi|asar|vsix|crx|whl|jar|war|iso)$/i;
const CODE_EXT_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|pyw|go|rs|java|kt|kts|c|cc|cpp|cxx|h|hpp|cs|php|rb|swift|dart|lua|sh|bash|zsh|fish|ps1|psm1|psd1|cmd|bat|vbs|vbe|wsf|reg|ahk|pl|r|scala|groovy|zig|nim|smali|asm|s|patch|diff|glsl|wgsl|hlsl|wat|sql|html|htm|css|scss|sass|less|vue|svelte|astro|json|jsonc|json5|jsonl|ndjson|yaml|yml|toml|xml|ini|conf|cfg|properties|env|example|pbtxt|pem|crt|cer|csr|hcl|tf|tfvars|nix|bicep|gradle|cmake|makefile|dockerfile|proto|graphql|gql|prisma|gitignore|gitattributes|editorconfig)$/i;
const CODE_NAME_RE = /^(?:dockerfile|makefile|containerfile|jenkinsfile|procfile|vagrantfile|cmakelists\.txt|gemfile|rakefile)$/i;
const DOC_EXT_RE = /\.(?:md|mdx|txt|log|csv|tsv|rst|adoc|tex|org|srt|vtt|ass|pdf|doc|docx|xls|xlsx|ppt|pptx|wps|et|dps|rtf|odt|ods|odp|pages|numbers|key|epub|mobi|azw3|djvu)$/i;
const KEEP_OTHER_EXT_RE = /\.(?:so|dll|sys|dex|odex|vdex|elf|pdb|class|idsig|jks|keystore|bks|bin|dat|img|ttf|otf|woff|woff2|ttc|db|sqlite|sqlite3|pb|parquet|onnx|safetensors|gguf|pt|pth|tif|tiff|heic|heif|psd|raw)$/i;
const ALLOW_DOTFILES = new Set(['.gitignore', '.gitattributes', '.editorconfig', '.env.example', '.env.sample', '.env.template', '.env.dist']);
const SAFE_ENV_TEMPLATES = new Set(['.env.example', '.env.sample', '.env.template', '.env.dist']);

function isBlockedEnvFile(name) {
  const low = String(name || '').toLowerCase();
  return (low === '.env' || low.startsWith('.env.')) && !SAFE_ENV_TEMPLATES.has(low);
}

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
  '.jfif': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.cur': 'image/x-icon',
  '.avif': 'image/avif',
  '.apng': 'image/apng',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.flv': 'video/x-flv',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus'
};

const MAX_CACHE_ENTRIES = 64;
const RESOURCE_CACHE_TTL_MS = 2500;
const TRANSCRIPT_CHUNK_BYTES = 256 * 1024;
const TRANSCRIPT_PREFIX_BYTES = 128;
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
  if (MEDIA_EXT_RE.test(name)) return 'media';
  if (PACKAGE_EXT_RE.test(name)) return 'package';
  if (CODE_EXT_RE.test(name) || CODE_NAME_RE.test(name) || SAFE_ENV_TEMPLATES.has(name.toLowerCase())) return 'code';
  if (DOC_EXT_RE.test(name)) return 'doc';
  return 'other';
}

function isTextPreviewable(kind, filePath) {
  if (kind === 'code') return true;
  if (kind === 'doc') return /\.(?:md|mdx|txt|log|csv|tsv|rst|adoc|tex|org|srt|vtt|ass)$/i.test(String(filePath || ''));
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
  if (norm.includes('/.ssh/') || norm.includes('/.aws/') || norm.includes('/.gnupg/')) return true;
  if (norm.includes('/scratch/') && norm.includes('/extracted/')) return true;
  if (/^[a-z]:\/windows\//i.test(norm) || /^[a-z]:\/program files(?: \(x86\))?\//i.test(norm)) return true;
  const base = basename(absPath).toLowerCase();
  if (isBlockedEnvFile(base)) return true;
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

function extractCleanUserTitle(rawContent) {
  let s = String(rawContent || '');
  const reqMatch = s.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i);
  if (reqMatch) s = reqMatch[1];
  s = s.replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, ' ').replace(/\[Attachment:[^\]]*\]/gi, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > 28 ? `${s.slice(0, 28)}...` : s;
}

function collectPathsFromArgs(args, addRef) {
  if (!args || typeof args !== 'object') return;
  for (const key of ['Path', 'TargetFile', 'AbsolutePath', 'OutputFile', 'ArtifactPath', 'path']) {
    if (typeof args[key] === 'string' && args[key]) addRef(args[key]);
  }
  for (const arrKey of ['paths', 'Paths', 'files', 'Files']) {
    if (Array.isArray(args[arrKey])) {
      for (const v of args[arrKey]) {
        if (typeof v === 'string' && v) addRef(v);
      }
    }
  }
  if (Array.isArray(args.edits)) {
    for (const ed of args.edits) {
      if (typeof ed?.path === 'string' && ed.path) addRef(ed.path);
    }
  }
  if (Array.isArray(args.queries)) {
    for (const q of args.queries) {
      if (typeof q?.path === 'string' && q.path) addRef(q.path);
    }
  }
}

export function scanTextForLinks(str, addRef) {
  if (!str || typeof str !== 'string') return;
  for (const m of str.matchAll(/file:\/\/\/[^\s"'`<>()\]]+/gi)) {
    addRef(m[0]);
  }
  for (const m of str.matchAll(/(?<![A-Za-z0-9_])([A-Za-z]:(?:\\|\/(?!\/))[^\s"'`<>|*?\r\n]+?\.[A-Za-z0-9_-]{1,16})/g)) {
    addRef(m[1].replace(/\\\\/g, '\\'));
  }
  for (const m of str.matchAll(/(?<![A-Za-z0-9_])([A-Za-z]:(?:\\|\/(?!\/))[^\s"'`<>|*?\r\n]+?[/\\](?:Dockerfile|Makefile|Jenkinsfile|Containerfile|Vagrantfile|Procfile|Gemfile|Rakefile))(?=$|[\s"'`<>|*?])/gi)) {
    addRef(m[1].replace(/\\\\/g, '\\'));
  }
  for (const m of str.matchAll(/(?:^|[\s"'`(\[=,])(\/(?!\/)[^\s"'`<>|*?:\r\n]+?\/[^\s"'`<>|*?:\r\n]*?\.[A-Za-z0-9_-]{1,16})(?=$|[\s"'`<>|*?),;\]])/g)) {
    addRef(m[1]);
  }
  for (const m of str.matchAll(/(?:^|[\s"'`(\[=,])(\/(?!\/)[^\s"'`<>|*?:\r\n]+?\/(?:Dockerfile|Makefile|Jenkinsfile|Containerfile|Vagrantfile|Procfile|Gemfile|Rakefile))(?=$|[\s"'`<>|*?),;\]])/gi)) {
    addRef(m[1]);
  }
}

function readFilePrefix(fd, size) {
  const len = Math.min(size, TRANSCRIPT_PREFIX_BYTES);
  if (len <= 0) return Buffer.alloc(0);
  const buf = Buffer.allocUnsafe(len);
  const n = readSync(fd, buf, 0, len, 0);
  return n === len ? buf : buf.subarray(0, n);
}

function processTranscriptLine(line, state) {
  if (!line || !line.trim()) return;
  let obj;
  try { obj = JSON.parse(line); } catch { return; }
  const parsedTime = obj.created_at ? Date.parse(obj.created_at) : 0;
  const eventTimeMs = Number.isFinite(parsedTime) && parsedTime > 0 ? Math.round(parsedTime) : 0;
  const addRef = raw => {
    const abs = tryResolveLocalRef(raw);
    if (!abs) return;
    const key = normalizePathKey(abs);
    state.seq += 1;
    const prev = state.refMap.get(key);
    state.refMap.set(key, {
      absPath: abs,
      eventTimeMs: Math.max(prev?.eventTimeMs || 0, eventTimeMs),
      refSeq: state.seq
    });
  };

  if (obj.type === 'PLANNER_RESPONSE') {
    scanTextForLinks(obj.content, addRef);
    if (Array.isArray(obj.tool_calls)) {
      for (const tc of obj.tool_calls) {
        collectPathsFromArgs(tc?.args, addRef);
      }
    }
  } else if (obj.type === 'USER_INPUT') {
    if (!state.title) state.title = extractCleanUserTitle(obj.content);
    scanTextForLinks(obj.content, addRef);
  }
}

function extractTranscriptData(cid, opts = {}) {
  const realConv = resolveSafeConversationDir(cid, opts);
  if (!realConv) return { title: '', refs: [] };
  const logPath = join(realConv, '.system_generated', 'logs', 'transcript.jsonl');
  if (!existsSync(logPath)) return { title: '', refs: [] };

  let st;
  try {
    st = statSync(logPath);
    if (!st.isFile()) return { title: '', refs: [] };
  } catch {
    return { title: '', refs: [] };
  }

  const sig = `${Math.round(st.mtimeMs)}:${st.size}`;
  const cached = transcriptRefCache.get(realConv);
  if (cached && cached.sig === sig) {
    return cached.data;
  }

  let fd;
  try {
    fd = openSync(logPath, 'r');
    const prefix = readFilePrefix(fd, st.size);
    const canAppend = Boolean(
      cached &&
      st.size > cached.size &&
      cached.committedOffset <= st.size &&
      cached.prefix.length > 0 &&
      cached.prefix.length <= prefix.length &&
      prefix.subarray(0, cached.prefix.length).equals(cached.prefix)
    );

    const parseState = canAppend
      ? { title: cached.title, seq: cached.seq, refMap: new Map(cached.refMap) }
      : { title: '', seq: 0, refMap: new Map() };
    let pos = canAppend ? cached.committedOffset : 0;
    let committedOffset = pos;
    let carry = Buffer.alloc(0);
    const chunkBuf = Buffer.allocUnsafe(TRANSCRIPT_CHUNK_BYTES);

    while (pos < st.size) {
      const toRead = Math.min(TRANSCRIPT_CHUNK_BYTES, st.size - pos);
      const bytesRead = readSync(fd, chunkBuf, 0, toRead, pos);
      if (bytesRead <= 0) break;
      pos += bytesRead;
      const slice = chunkBuf.subarray(0, bytesRead);
      const combined = carry.length ? Buffer.concat([carry, slice]) : slice;
      let lineStart = 0;
      while (lineStart < combined.length) {
        const nl = combined.indexOf(0x0a, lineStart);
        if (nl < 0) break;
        const lineEnd = nl > lineStart && combined[nl - 1] === 0x0d ? nl - 1 : nl;
        processTranscriptLine(combined.subarray(lineStart, lineEnd).toString('utf8'), parseState);
        committedOffset += (nl - lineStart + 1);
        lineStart = nl + 1;
      }
      carry = lineStart < combined.length ? Buffer.from(combined.subarray(lineStart)) : Buffer.alloc(0);
    }

    let data;
    if (carry.length > 0) {
      const tailState = {
        title: parseState.title,
        seq: parseState.seq,
        refMap: new Map(parseState.refMap)
      };
      processTranscriptLine(carry.toString('utf8').replace(/\r$/, ''), tailState);
      data = { title: tailState.title, refs: [...tailState.refMap.values()] };
    } else {
      data = { title: parseState.title, refs: [...parseState.refMap.values()] };
    }

    setBoundedCache(transcriptRefCache, realConv, {
      sig,
      size: st.size,
      prefix,
      committedOffset,
      title: parseState.title,
      seq: parseState.seq,
      refMap: parseState.refMap,
      data
    });
    return data;
  } catch {
    return { title: '', refs: [] };
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

export function extractTranscriptFileRefs(cid, opts = {}) {
  return extractTranscriptData(cid, opts).refs.map(r => r.absPath);
}

export function extractConversationTitle(cid, opts = {}) {
  return extractTranscriptData(cid, opts).title;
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

  const pushFile = (abs, source, relPath = '', meta = {}) => {
    const key = normalizePathKey(abs);
    if (seenAbs.has(key)) return;
    let st;
    try { st = statSync(abs); } catch { return; }
    if (!st.isFile()) return;
    const name = basename(abs);
    if (isBlockedEnvFile(name)) return;
    const kind = classifyResourceKind(name);
    if (kind === 'other' && source === 'ref' && !KEEP_OTHER_EXT_RE.test(name)) return;
    if (name.startsWith('.') && source !== 'upload' && !ALLOW_DOTFILES.has(name.toLowerCase())) return;
    if (name.endsWith('.metadata.json') || name.includes('.resolved')) return;

    const mtimeMs = Math.round(st.mtimeMs);
    const sortTimeMs = source === 'ref'
      ? Math.max(mtimeMs, meta.eventTimeMs || 0)
      : mtimeMs;
    const extLabel = extname(name).replace(/^\./, '').toUpperCase() || name.toUpperCase() || 'FILE';
    const mediaType = kind === 'media' ? (VIDEO_EXT_RE.test(name) ? 'video' : 'audio') : '';

    seenAbs.add(key);
    items.push({
      id: relPath || key,
      name,
      ext: extLabel,
      kind,
      mediaType,
      source,
      relPath,
      absPath: abs,
      folderHint: formatFolderHint(abs, realConv),
      previewable: isTextPreviewable(kind, name),
      size: st.size,
      mtimeMs,
      sortTimeMs,
      refSeq: meta.refSeq || 0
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
    const { refs } = extractTranscriptData(cid, opts);
    for (const ref of refs) {
      pushFile(ref.absPath, 'ref', '', { eventTimeMs: ref.eventTimeMs, refSeq: ref.refSeq });
    }
  }

  items.sort((a, b) => a.sortTimeMs - b.sortTimeMs || a.refSeq - b.refSeq || a.name.localeCompare(b.name));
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

function trimIncompleteUtf8Tail(buf) {
  let i = buf.length - 1;
  let cont = 0;
  while (i >= 0 && cont < 3 && (buf[i] & 0xc0) === 0x80) {
    cont += 1;
    i -= 1;
  }
  if (i < 0) return buf;
  const lead = buf[i];
  if ((lead & 0x80) === 0) return buf;
  let need = 1;
  if ((lead & 0xe0) === 0xc0) need = 2;
  else if ((lead & 0xf0) === 0xe0) need = 3;
  else if ((lead & 0xf8) === 0xf0) need = 4;
  return (buf.length - i) < need ? buf.subarray(0, i) : buf;
}

function trimIncompleteUtf8Head(buf) {
  let i = 0;
  let skipped = 0;
  while (i < buf.length && skipped < 3 && (buf[i] & 0xc0) === 0x80) {
    i += 1;
    skipped += 1;
  }
  return i > 0 ? buf.subarray(i) : buf;
}

export function readSafeTextPreview(absPath, maxBytes = 256 * 1024, opts = {}) {
  try {
    const st = statSync(absPath);
    if (!st.isFile()) return { ok: false, error: '不是有效文件' };
    const readLen = Math.min(st.size, maxBytes);
    const truncated = st.size > maxBytes;
    const useTail = Boolean(opts?.tail && truncated);
    const offset = useTail ? Math.max(0, st.size - readLen) : 0;
    const fd = openSync(absPath, 'r');
    const buf = Buffer.alloc(readLen);
    try {
      readSync(fd, buf, 0, readLen, offset);
    } finally {
      closeSync(fd);
    }
    if (buf.includes(0)) {
      return { ok: false, binary: true, error: 'BINARY_FILE', size: st.size };
    }
    const safeBuf = truncated ? (useTail ? trimIncompleteUtf8Head(buf) : trimIncompleteUtf8Tail(buf)) : buf;
    const text = safeBuf.toString('utf8');
    return {
      ok: true,
      text,
      truncated,
      tail: useTail,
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
    let imageCount = 0;
    let mediaCount = 0;
    let packageCount = 0;
    let codeCount = 0;
    let docCount = 0;
    let otherCount = 0;
    let latestMtime = c.mtimeMs;
    for (const x of res) {
      const t = x.sortTimeMs || x.mtimeMs;
      if (t > latestMtime) latestMtime = t;
      if (x.kind === 'image') imageCount += 1;
      else if (x.kind === 'media') mediaCount += 1;
      else if (x.kind === 'package') packageCount += 1;
      else if (x.kind === 'code') codeCount += 1;
      else if (x.kind === 'doc') docCount += 1;
      else if (x.kind === 'other') otherCount += 1;
    }
    out.push({
      cid: c.cid,
      title: extractConversationTitle(c.cid, { env, home }),
      count: res.length,
      imageCount,
      mediaCount,
      packageCount,
      codeCount,
      docCount,
      otherCount,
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

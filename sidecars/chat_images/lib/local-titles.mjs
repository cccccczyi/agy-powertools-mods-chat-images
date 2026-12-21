import { closeSync, constants, lstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';

export function isValidCid(cid) {
  return typeof cid === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(cid.trim());
}

const MAX_ANNOTATION = 64 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true });
const closing = new Map([['{', '}'], ['[', ']'], ['<', '>']]);
const escapes = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', '"': '"', "'": "'", '?': '?' };

function cleanTitle(value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\x00-\x08\x0e-\x1f\ufffd\ud800-\udfff]/u.test(value)) return '';
  return value.replace(/\s+/g, ' ').trim();
}

// Octal and hex escapes represent bytes of a UTF-8 string, not Unicode code points.
function decodeTitle(raw) {
  return cleanTitle(raw.replace(/(?:\\(?:[0-7]{1,3}|[xX][\da-fA-F]{1,2}))+|\\(?:u[\da-fA-F]{4}|U[\da-fA-F]{8}|.)/g, chunk => {
    const key = chunk[1];
    if (key in escapes) return escapes[key];
    if (chunk.length > 2 && (key === 'u' || key === 'U')) return String.fromCodePoint(parseInt(chunk.slice(2), 16));
    const bytes = chunk.slice(1).split('\\').map(s => /^[xX]/.test(s) ? parseInt(s.slice(1), 16) : parseInt(s, 8));
    if (bytes.some(b => !Number.isInteger(b) || b > 255)) throw new Error('Invalid escape');
    return utf8.decode(Uint8Array.from(bytes));
  }));
}

function annotationTitle(text) {
  // Skip strings and comments while tracking nested messages, lists and extensions.
  const tokens = text.match(/#[^\r\n]*|\/\/[^\r\n]*|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[\w.]+|\S/g) || [];
  const stack = [];
  let title;
  for (let i = 0; i < tokens.length; i++) {
    const part = tokens[i];
    if (part === '"' || part === "'") return '';
    if (closing.has(part)) stack.push(closing.get(part));
    else if ('}]>'.includes(part)) {
      if (stack.pop() !== part) return '';
    } else if (!stack.length && part === 'title') {
      if (title !== undefined || tokens[++i] !== ':') return '';
      const value = tokens[++i];
      if (!value || value.length < 2 || !/^["']/.test(value)) return '';
      title = decodeTitle(value.slice(1, -1));
    }
  }
  return stack.length ? '' : title || '';
}

function readAnnotation(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile() || !stat.size || stat.size > MAX_ANNOTATION) return '';
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const buf = Buffer.alloc(stat.size + 1);
    const size = readSync(fd, buf);
    return size === stat.size ? annotationTitle(utf8.decode(buf.subarray(0, size))) : '';
  } finally {
    closeSync(fd);
  }
}

export function readLocalTitles(dataDir, ids) {
  const titles = new Map();
  let db;
  try {
    if (!dataDir || !lstatSync(dataDir).isDirectory()) return titles;
    const wanted = new Set(Array.from(ids).filter(id => isValidCid(id) && id === id.trim()));
    const dir = join(dataDir, 'annotations');
    if (lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
      for (const id of wanted) {
        try {
          const title = readAnnotation(join(dir, id + '.pbtxt'));
          if (title) titles.set(id, title);
        } catch { /* Ignore incomplete or malformed annotations independently. */ }
      }
    }
    if (wanted.size === titles.size) return titles;
    const path = join(dataDir, 'conversation_summaries.db');
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return titles;
    if (['-wal', '-shm', '-journal'].some(s => lstatSync(path + s, { throwIfNoEntry: false })?.isSymbolicLink())) return titles;
    // Older node:sqlite versions ignore readOnly. Do not open the user's database there.
    const [major, minor] = process.versions.node.split('.').map(Number);
    if (major < 22 || (major === 22 && minor < 12) || (major === 23 && minor < 3)) return titles;
    const DatabaseSync = process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
    if (!DatabaseSync) return titles;
    db = new DatabaseSync(path, { readOnly: true });
    const statement = db.prepare('SELECT title FROM conversation_summaries WHERE conversation_id = ?');
    for (const id of wanted) {
      if (titles.has(id)) continue;
      const title = cleanTitle(statement.get(id)?.title);
      if (title) titles.set(id, title);
    }
  } catch { /* The index is optional and may be busy or unavailable. */ }
  finally { try { db?.close(); } catch {} }
  return titles;
}

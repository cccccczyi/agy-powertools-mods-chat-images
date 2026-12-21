import { randomBytes } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { isValidCid, scanConversationResources } from './scanner.mjs';

const TICKET_TTL = 45_000;
const MAX_TICKETS = 64;

export function composerPathToFileUri(path) {
  // The composer expects an encoded, lower-case drive prefix (file:///c%3A/...).
  if (/^[A-Za-z]:[\\/]/.test(path)) {
    path = '/' + path[0].toLowerCase() + path.slice(1).replaceAll('\\', '/');
  } else if (path.startsWith('\\\\')) {
    path = path.replaceAll('\\', '/');
  }
  return (path.startsWith('//') ? 'file:' : 'file://') + path.split('/').map(encodeURIComponent).join('/');
}

function verifiedFile({ cid, id }) {
  if (!isValidCid(cid) || typeof id !== 'string' || !id) return null;
  // Uploads and artifacts must use their exact relative IDs. Only transcript
  // references may have an absolute path as their scanner-issued ID.
  const item = scanConversationResources(cid, { forceFresh: true }).find(it => it.id === id);
  if (!item) return null;
  const { absPath: path, name } = item;
  try {
    const stat = lstatSync(path);
    if (!stat.isFile() || realpathSync(path) !== path) return null;
    return { path, uri: composerPathToFileUri(path), name, size: stat.size };
  } catch {
    return null;
  }
}

export function createDragFiles() {
  const tickets = new Map();
  return {
    start({ cid, id }) {
      if (!verifiedFile({ cid, id })) return null;
      const now = Date.now();
      for (const [key, entry] of tickets) {
        if (entry.expires <= now) tickets.delete(key);
      }
      if (tickets.size >= MAX_TICKETS) tickets.delete(tickets.keys().next().value);
      const ticket = randomBytes(24).toString('hex');
      tickets.set(ticket, { cid, id, expires: now + TICKET_TTL });
      return ticket;
    },
    resolve(body) {
      if (!Object.hasOwn(body, 'ticket')) return verifiedFile(body);
      const entry = tickets.get(body.ticket);
      tickets.delete(body.ticket);
      if (!entry || entry.expires <= Date.now() || 'cid' in body || 'id' in body) return null;
      return verifiedFile(entry);
    }
  };
}

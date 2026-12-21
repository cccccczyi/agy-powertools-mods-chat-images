// Serialized with the shared wall. The only extra control in an Aux Pane is
// the conversation picker. The current conversation can be outside the recent list.
export function createPaneController({ state, tr, fmtTime, request, load, render }) {
  const host = window.sidecar;
  const picker = document.createElement('select');
  picker.id = 'convSel';
  picker.className = 'ptmod-ci-conversation';
  const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(id.trim()) ? id.trim() : '';
  function current() {
    try { return validId(host?.conversationId); } catch { return ''; }
  }
  let observed = current();
  let lastGetter = observed;
  let allowRecent = !observed;
  let selected = observed;
  let recent = [];
  let currentEntry = null;
  let listRequest = 0;
  let pending = false;
  let failed = false;
  let lastCheck = 0;
  let unsubscribe;

  function labels() {
    const choices = [];
    const add = (cid, text) => {
      const option = document.createElement('option');
      option.value = cid;
      option.textContent = text;
      choices.push(option);
    };
    if (!selected && recent.length) add('', tr('selectConversation'));
    const ids = [...new Set([observed, selected, ...recent.map(c => c.cid)])].filter(Boolean);
    const entries = new Map(recent.map(c => [c.cid, c]));
    if (currentEntry?.cid === observed) entries.set(observed, currentEntry);
    for (const cid of ids) {
      const entry = entries.get(cid);
      const parts = [];
      if (cid === observed) parts.push(tr('currentConversation'));
      if (entry?.title) parts.push(entry.title);
      // Keep real names prominent. Show an ID only for unnamed or duplicate chats.
      if (!entry?.title || ids.some(id => id !== cid && entries.get(id)?.title === entry.title)) {
        parts.push(cid.slice(0, 8));
      }
      if (entry?.count != null) parts.push(tr('fileCount', { n: entry.count }), fmtTime(entry.latestMtime));
      add(cid, parts.filter(Boolean).join(' · '));
    }
    if (!choices.length) add('', tr(pending ? 'loadingConversations' : failed ? 'conversationsFailed' : 'noConversations'));
    picker.replaceChildren(...choices);
    picker.value = selected;
    picker.disabled = !selected && !recent.length;
    picker.title = picker.selectedOptions[0]?.textContent || '';
    picker.setAttribute('aria-label', tr('selectConversation'));
    document.documentElement.lang = state.lang;
    document.title = tr('paneTitle');
  }

  function select(cid) {
    if (selected === cid) return;
    selected = cid;
    labels();
    void load(true);
  }
  picker.addEventListener('change', () => select(picker.value));

  function hostChanged(value) {
    if (!state.active) return;
    lastGetter = current();
    const raw = value && typeof value === 'object'
      ? ('conversationId' in value ? value.conversationId : value.cid) : value;
    const cid = raw === undefined ? lastGetter : validId(raw);
    if (cid === observed) return;
    // Once the host has identified a chat, its empty state must clear the wall.
    allowRecent = false;
    observed = cid;
    if (selected === cid) labels();
    else select(cid);
    void refresh(true);
  }

  async function refresh(listOnly = false) {
    if (state.expired) { location.reload(); return; }
    if (!state.active) return;
    const id = ++listRequest;
    pending = true;
    const wasFailed = failed;
    failed = false;
    lastCheck = Date.now();
    if (!listOnly) {
      labels();
      // Do not make an open conversation wait for the scan of older sessions.
      if (selected) void load(true);
      else render();
    }
    try {
      const data = await request('conversations', observed ? { cid: observed } : {});
      if (id !== listRequest) return;
      if (!Array.isArray(data.conversations)) throw new Error('Invalid conversation list');
      recent = data.conversations.filter(c => validId(c?.cid));
      currentEntry = data.current?.cid === observed ? data.current : null;
    } catch {
      if (id === listRequest) failed = true;
    } finally {
      if (id === listRequest && state.active) {
        pending = false;
        if (!selected && allowRecent && recent.length) select(recent[0].cid);
        else {
          labels();
          if (!listOnly || !selected || wasFailed !== failed) render();
        }
      }
    }
  }

  function start() {
    if (typeof host?.onConversationChange === 'function') {
      try { unsubscribe = host.onConversationChange(hostChanged); } catch { /* Poll the getter instead. */ }
    }
    void refresh();
  }

  function poll() {
    if (document.hidden || state.expired) return;
    const cid = current();
    if (cid !== lastGetter) { hostChanged(cid); return; }
    if (selected && !state.loading) void load();
    if (!pending && document.activeElement !== picker && Date.now() - lastCheck >= 30000) void refresh(true);
  }

  function stop() {
    if (typeof unsubscribe === 'function') unsubscribe();
    else unsubscribe?.dispose?.();
  }

  return {
    picker, labels, start, poll, stop, refresh,
    get cid() { return selected; },
    get hostCid() { return observed; },
    get loading() { return pending; },
    get failed() { return failed; }
  };
}

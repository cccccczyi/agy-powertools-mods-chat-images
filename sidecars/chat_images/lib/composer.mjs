// Serialized into the conversation page. Resolve the destination at drop time.
export function createComposer() {
  const box = '[data-testid="agent-input-box"], [aria-label="Message input"], [data-agy-original-aria-label="Message input"], .surface-composer-card';
  const view = '[data-testid="conversation-view"], [data-testid="chat-pane"]';
  const surface = view + ', main, [role="main"], [data-testid="overview-panel-host"], [data-testid="aux-pane-split"] > :first-child';
  const editor = 'textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';
  const lexical = '[data-lexical-editor="true"]';
  const exclude = [
    'aside', 'nav', '[role="navigation"]', '[role="complementary"]', '.bg-sidebar',
    'dialog', '[role="dialog"]', '[aria-modal="true"]', '[role="menu"]', '[role="tree"]',
    '[role="search"]', '[data-testid^="search"]', '[data-agy-editor-slot]', '[data-agy-management-page]',
    '[data-agy-ext-root]', '[data-agy-powertools-root]', 'iframe', '[data-testid="sidecar-iframe-slot"]',
    // The overview *host* can contain the whole conversation. Exclude only the panel.
    '[data-testid="overview-panel"]', '[data-testid="overview-panel-host-overlay"]', '[data-testid="overview-panel-host-sibling"]',
    '[data-testid="side-question-tab-conversation"]', '[data-testid="subagent-tab-conversation"]',
    '[data-testid="comment-box"]', '[data-testid="agy-inline-edit-host"]', '[data-testid="subagent-node"]',
    '[data-testid="sidebar-navigation-items"]', '.monaco-editor', '.monaco-diff-editor', '.xterm',
    '[hidden]', '[inert]', '[aria-hidden="true"]'
  ].join(',');
  const usable = el => el?.isConnected && !el.closest(exclude) && el.getClientRects().length > 0
    && getComputedStyle(el).visibility === 'visible';

  function matchesRoute(root) {
    const route = location.pathname.match(/^\/c\/([^/]+)/)?.[1];
    if (!route) return false;
    try {
      const cid = globalThis.__agyNativeAdapter?.composerCascadeId?.(root);
      return !cid || cid === route;
    } catch { return false; }
  }
  const inConversation = root => usable(root) && matchesRoute(root);

  // A single composer can match several nested selectors (card, box, Lexical).
  function rootsIn(scope, selector) {
    const result = [];
    for (const el of scope.querySelectorAll(selector)) {
      if (result.some(parent => parent.contains(el)) || !usable(el)) continue;
      result.push(el);
    }
    return result;
  }

  function nativeEditor(anchor) {
    try {
      const native = globalThis.__agyNativeAdapter?.findComposer?.(anchor);
      return native?.editor?.getRootElement?.() || native?.box?.getInputCardElement?.();
    } catch { return null; }
  }

  function targetAt(x, y) {
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit.closest(exclude)) return null;
    const direct = hit.closest(box);
    const scope = hit.closest(surface);
    const field = hit.closest('input, select, [role="textbox"], ' + editor);
    if (!direct && hit.closest('header, [role="tablist"], [role="toolbar"], button, [role="button"]')) return null;
    // A layout wrapper can use display:contents and have no rect of its own.
    if (scope && !matchesRoute(scope)) return null;

    let root = direct;
    if (!root) {
      // The transcript, its padding and the composer can be siblings. Prefer
      // the local pane, then a unique input in this chat window.
      let roots = scope ? rootsIn(scope, box) : [];
      if (!roots.length) roots = rootsIn(document, box);
      if (!roots.length) {
        const native = nativeEditor(scope || hit);
        if (native && !inConversation(native)) return null;
        roots = native ? [native] : rootsIn(document, lexical).filter(el => el.matches(editor));
      }
      if (roots.length > 1) return null;
      root = roots[0];
      if (!root) {
        // Do not write to an arbitrary textbox when the host changes its markup.
        if (!usable(scope) || field || !scope.matches(view + ', main, [role="main"]')) return null;
        const adapter = globalThis.__agyNativeAdapter;
        let mention = false;
        try {
          mention = adapter?.active !== false && typeof adapter?.attachFileToComposer === 'function'
            && adapter.canAttachMention?.(scope) === true;
        } catch {}
        return { root: scope, copyOnly: !mention };
      }
      const fromView = hit.closest(view);
      const toView = root.closest(view);
      if (fromView && toView && !fromView.contains(toView) && !toView.contains(fromView)) return null;
      const parent = root.parentElement;
      const sibling = parent && parent !== document.body && parent.contains(hit) && !root.closest(surface);
      if (!scope && !sibling && !root.contains(hit) && !hit.contains(root)) {
        // A transparent layer or empty margin may be above the transcript.
        const overChat = [...document.querySelectorAll(view)].some(el => {
          const rect = el.getBoundingClientRect();
          return usable(el) && x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
        });
        if (!overChat) return null;
      }
    }
    if (!inConversation(root)) return null;
    const candidates = root.matches(editor) ? [root] : rootsIn(root, editor);
    let editable = candidates[0];
    if (candidates.length > 1) {
      const primary = candidates.filter(el => el.matches(lexical));
      editable = primary.length === 1 ? primary[0] : nativeEditor(root);
      if (!candidates.includes(editable)) return null;
    }
    if (editable && !inConversation(editable)) return null;
    if (field && field !== editable && field !== root) return null;
    return { root, editable };
  }

  function keepSelectionText(el) {
    if (!el) return;
    if (el.tagName === 'TEXTAREA') {
      if (el.selectionStart !== el.selectionEnd) el.setSelectionRange(el.selectionEnd, el.selectionEnd);
      return;
    }
    const sel = document.getSelection();
    if (sel && !sel.isCollapsed && el.contains(sel.anchorNode) && el.contains(sel.focusNode)) {
      sel.collapseToEnd();
    }
  }

  function insertText(el, path, current) {
    const area = el.tagName === 'TEXTAREA';
    if (el.disabled || el.readOnly || el.closest('[aria-disabled="true"]') || (!area && !el.isContentEditable)) return false;
    const selection = document.getSelection();
    const range = !area && selection?.rangeCount && el.contains(selection.anchorNode) && el.contains(selection.focusNode)
      ? selection.getRangeAt(0).cloneRange() : null;
    const end = el.selectionEnd;
    el.focus({ preventScroll: true });
    if (!current() || document.activeElement !== el) return false;
    if (area) {
      const event = { bubbles: true, composed: true, inputType: 'insertText', data: path };
      if (!el.dispatchEvent(new InputEvent('beforeinput', { ...event, cancelable: true }))) return false;
      if (!current() || document.activeElement !== el) return false;
      el.setRangeText(path, end, end, 'end');
      el.dispatchEvent(new InputEvent('input', event));
      return true;
    }
    // Keep Lexical's input and undo handling. Never replace the editor DOM.
    if (range && el.contains(range.commonAncestorContainer)) {
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      selection.collapse(el, el.childNodes.length);
    }
    if (!current() || !el.contains(selection.focusNode)) return false;
    return document.execCommand('insertText', false, path);
  }

  async function copyPath(path) {
    try {
      await navigator.clipboard.writeText(path);
      return 'copied';
    } catch { return 'failed'; }
  }

  async function insert(target, file, isCurrent) {
    const { root, editable, copyOnly } = target || {};
    const current = () => isCurrent() && inConversation(root) && (!editable || (root.contains(editable) && inConversation(editable)));
    if (!current()) return 'cancelled';
    if (!file?.path) return 'failed';
    if (copyOnly) return copyPath(file.path);
    const draft = () => editable?.value ?? editable?.textContent ?? root.textContent;
    const before = draft();
    const adapter = globalThis.__agyNativeAdapter;
    const snapshot = () => {
      try { return adapter?.readComposerDraft?.(root)?.snapshot?.json; } catch { return null; }
    };
    let previous;
    keepSelectionText(editable);
    try {
      if (file.uri && adapter?.active !== false && typeof adapter?.attachFileToComposer === 'function'
          && (typeof adapter.canAttachMention !== 'function' || adapter.canAttachMention(root))) {
        // Dragging from a frame can leave focus in the pane. Lexical needs
        // an active selection when the host dispatches its mention command.
        editable?.focus({ preventScroll: true });
        keepSelectionText(editable);
        if (!current()) return 'cancelled';
        previous = snapshot();
        const result = await adapter.attachFileToComposer({ ...file, mode: 'mention', kind: 'file' }, root);
        // Some hosts acknowledge dispatch even when Lexical ignored the command.
        // Wait for the editor commit and check its document when the API allows it.
        if (previous) await new Promise(resolve => requestAnimationFrame(resolve));
        if (!current()) return 'cancelled';
        if (result === true || result?.ok === true) {
          if (!previous || snapshot() !== previous || draft() !== before) return 'mention';
        }
      }
    } catch { /* Some host versions do not support native mentions. */ }
    // A rejected host operation may already have changed the draft.
    if (!current() || draft() !== before || (previous && snapshot() !== previous)) return 'cancelled';
    try {
      keepSelectionText(editable);
      if (editable && insertText(editable, file.path, current)) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    } catch { /* A read-only editor can reject insertText. */ }
    if (!current()) return 'cancelled';
    if (draft() !== before) return 'path';
    return copyPath(file.path);
  }

  return { targetAt, insert };
}

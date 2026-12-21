// Serialized in both documents. The chat owns the drop target and the editor.
// A pane transfers pointer positions and a short-lived, single-use file ticket.
export function createWallDrag({ channel, state, pane, composer, getCid, tr, request, showToast, fileIcon, detectThemeMode }) {
  const loopback = /^https?:\/\/(?:127\.0\.0\.1|localhost):\d+$/i;
  const events = new AbortController();
  const listen = (type, fn) => window.addEventListener(type, fn, { capture: true, signal: events.signal });
  let session = null;

  function create(pointerId) {
    cancel();
    const drag = { pointerId, cid: getCid(), timer: setTimeout(cancel, 45000) };
    session = drag;
    return drag;
  }

  function current(drag) {
    return session === drag && state.active && drag.cid && drag.cid === getCid()
      && (!drag.frame || drag.frame.isConnected);
  }

  function clearVisuals(drag) {
    drag.ghost?.remove();
    drag.highlight?.removeAttribute('data-ptmod-ci-drop');
    drag.open?.classList.remove('ptmod-ci-pulling');
    if (drag.open?.hasPointerCapture(drag.pointerId)) drag.open.releasePointerCapture(drag.pointerId);
  }

  function cancel() {
    if (!session) return;
    const drag = session;
    session = null;
    clearTimeout(drag.timer);
    clearTimeout(drag.noHost);
    clearVisuals(drag);
    drag.port?.postMessage({ type: 'cancel' });
    drag.port?.close();
    drag.resolveTicket?.('');
  }

  function ghost(drag) {
    const el = document.createElement('div');
    el.setAttribute('data-agy-ext-root', 'agy-powertools-mods-chat-images');
    el.dataset.ptmodTheme = detectThemeMode();
    el.className = 'ptmod-ci-drag';
    const name = document.createElement('span');
    name.textContent = drag.item.name;
    const hint = document.createElement('strong');
    drag.hint = hint;
    el.append(fileIcon(drag.item, true), name, hint);
    document.body.appendChild(el);
    return el;
  }

  function paint(drag, x, y) {
    const overFrame = drag.frame && document.elementFromPoint(x, y) === drag.frame;
    const target = !pane && !overFrame ? composer.targetAt(x, y) : null;
    const root = target?.copyOnly ? null : target?.root;
    if (drag.highlight !== root) {
      drag.highlight?.removeAttribute('data-ptmod-ci-drop');
      root?.setAttribute('data-ptmod-ci-drop', '');
      drag.highlight = root;
    }
    const el = drag.ghost ||= ghost(drag);
    el.hidden = Boolean(overFrame) || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight;
    if (el.hidden) return;
    el.classList.toggle('ptmod-ci-over', Boolean(target));
    const label = tr(target?.copyOnly ? 'dropCopyHint' : 'dropHint');
    if (drag.hint.textContent !== label) drag.hint.textContent = label;
    const left = x + 14 + el.offsetWidth < innerWidth ? x + 14 : Math.max(4, x - el.offsetWidth - 14);
    const top = y + 18 + el.offsetHeight < innerHeight ? y + 18 : Math.max(4, y - el.offsetHeight - 14);
    el.style.transform = 'translate(' + left + 'px,' + top + 'px)';
  }

  function begin(drag) {
    if (drag.started) return;
    drag.started = true;
    drag.open?.classList.add('ptmod-ci-pulling');
    drag.suppressClick?.();
    if (!pane || !drag.port) return;
    void request('drag-start', {}, { cid: drag.cid, id: drag.item.id }).then(({ ticket }) => {
      if (current(drag)) drag.port.postMessage({ type: 'ticket', ticket });
    }).catch(() => {
      if (!current(drag)) return;
      showToast(tr('dropMissing'));
      cancel();
    });
  }

  async function drop(drag, x, y) {
    if (!current(drag) || drag.released) return;
    const target = composer.targetAt(x, y);
    if (!target) {
      const hit = document.elementFromPoint(x, y);
      if (hit && !hit.closest('.ptmod-ci-wall, iframe')) showToast(tr('dropInvalid'));
      cancel();
      return;
    }
    drag.released = true;
    clearVisuals(drag);
    const same = () => {
      if (!current(drag) || !target.root.isConnected) return false;
      try {
        const owner = globalThis.__agyNativeAdapter?.composerCascadeId?.(target.root);
        return !owner || owner === drag.cid;
      } catch { return false; }
    };
    try {
      const key = drag.frame ? { ticket: await drag.ticket } : { cid: drag.cid, id: drag.item.id };
      if (!same() || (drag.frame && !key.ticket)) return;
      const { file } = await request('drag-file', {}, key);
      if (!same()) return;
      const status = await composer.insert(target, file, same);
      if (same() && status !== 'cancelled') {
        showToast(tr(({ mention: 'dropMention', path: 'dropPath', copied: 'dropCopied' })[status] || 'dropFailed', { name: file.name }));
      }
    } catch {
      if (same()) showToast(tr('dropMissing'));
    } finally {
      if (session === drag) cancel();
    }
  }

  function relay(drag, type, x, y) {
    drag.port?.postMessage({ type, x, y });
  }

  function move(event) {
    const drag = session;
    if (!drag || drag.released || !event.isTrusted || drag.pointerId !== event.pointerId) return;
    if (!current(drag) || !(event.buttons & 1)) { cancel(); return; }
    if (!drag.started && !drag.frame && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    if (drag.frame && !drag.started) drag.port.postMessage({ type: 'activate' });
    begin(drag);
    paint(drag, event.clientX, event.clientY);
    if (pane) relay(drag, 'move', event.clientX, event.clientY);
  }

  function up(event) {
    const drag = session;
    if (!drag || drag.released || !event.isTrusted || drag.pointerId !== event.pointerId) return;
    if (!drag.started || !current(drag)) { cancel(); return; }
    const { clientX: x, clientY: y } = event;
    if (!pane) { void drop(drag, x, y); return; }
    if (x >= 0 && x < innerWidth && y >= 0 && y < innerHeight) { cancel(); return; }
    drag.released = true;
    clearVisuals(drag);
    relay(drag, 'up', x, y);
    if (!drag.ready) {
      drag.noHost = setTimeout(() => {
        if (current(drag) && !drag.ready) {
          showToast(tr('dropNoHost'));
          cancel();
        }
      }, 800);
    }
  }

  // The frame may retain capture outside its viewport, or the browser may
  // deliver the last part of the gesture to the parent. Support both paths.
  function connect(drag) {
    const origins = location.ancestorOrigins;
    const parentOrigin = origins?.[origins.length - 1];
    if (window.top === window || !loopback.test(parentOrigin)) return;
    const { port1, port2 } = new MessageChannel();
    drag.port = port1;
    port1.onmessage = ({ data }) => {
      if (!current(drag)) return;
      if (data.type === 'cancel') { cancel(); return; }
      drag.ready = true;
      if (data.type === 'activate') begin(drag);
    };
    const { name, ext, kind } = drag.item;
    window.top.postMessage({
      type: channel, pointerId: drag.pointerId, hostCid: pane.hostCid, item: { name, ext, kind }
    }, parentOrigin, [port2]);
  }

  function receive(event) {
    const msg = event.data;
    if (msg?.type !== channel || !event.isTrusted || !event.ports[0] || !getCid()) return;
    if (msg.hostCid && msg.hostCid !== getCid()) return;
    if (typeof msg.item?.name !== 'string' || !Number.isInteger(msg.pointerId)) return;
    const frame = [...document.querySelectorAll('iframe')].find(el => el.contentWindow === event.source);
    if (!frame || !frame.offsetWidth || !frame.offsetHeight) return;
    const slot = frame.closest('[data-testid="sidecar-iframe-slot"]');
    if (!slot && event.origin !== 'null' && !loopback.test(event.origin)) return;
    const drag = create(msg.pointerId);
    drag.frame = frame;
    drag.item = msg.item;
    drag.port = event.ports[0];
    drag.ticket = new Promise(resolve => { drag.resolveTicket = resolve; });
    drag.port.onmessage = ({ data }) => {
      if (session !== drag) return;
      if (!current(drag) || data?.type === 'cancel') { cancel(); return; }
      if (data?.type === 'ticket') {
        if (/^[a-f0-9]{48}$/.test(data.ticket)) drag.resolveTicket(data.ticket);
        else cancel();
        return;
      }
      if (drag.released || !Number.isFinite(data?.x) || !Number.isFinite(data?.y)) return;
      const rect = frame.getBoundingClientRect();
      const x = rect.left + (frame.clientLeft + data.x) * rect.width / frame.offsetWidth;
      const y = rect.top + (frame.clientTop + data.y) * rect.height / frame.offsetHeight;
      if (data.type === 'move') {
        begin(drag);
        paint(drag, x, y);
      } else if (data.type === 'up' && drag.started) void drop(drag, x, y);
    };
    drag.port.postMessage({ type: 'ready' });
  }

  function bind(open, item) {
    if (!item.id || !item.displayPath || item.source === 'dom') return;
    open.classList.add('ptmod-ci-grab');
    open.title += '\n' + tr('dragTip');
    let moved = false;
    open.addEventListener('pointerdown', event => {
      if (!event.isTrusted || !event.isPrimary || event.button !== 0 || event.pointerType === 'touch') return;
      if (state.cid !== getCid()) return;
      event.preventDefault(); // Keep the composer selection, including its caret.
      moved = false;
      const drag = create(event.pointerId);
      Object.assign(drag, {
        open, item, x: event.clientX, y: event.clientY,
        suppressClick: () => { moved = true; }
      });
      open.setPointerCapture(event.pointerId);
      if (pane) connect(drag);
    });
    open.addEventListener('click', event => {
      if (moved && event.detail) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }

  if (!pane) listen('message', receive);
  listen('pointermove', move);
  listen('pointerup', up);
  listen('lostpointercapture', event => {
    if (session?.pointerId === event.pointerId && !session.released && session.open?.isConnected === false) cancel();
  });
  listen('pointercancel', cancel);
  listen('pagehide', cancel);
  listen('blur', event => {
    // After release, focusing the chat editor blurs the source pane.
    if (event.target === window && !(pane && session?.released)) cancel();
  });
  listen('keydown', event => {
    if (session && event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      session.suppressClick?.();
      cancel();
    }
  });
  return { bind, cancel, stop() { cancel(); events.abort(); } };
}

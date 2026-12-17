export function buildInjectScript({ apiBase, token, version = '1.1.0' }) {
  const cfg = JSON.stringify({ apiBase, token, version });
  return `(() => {
  const CFG = ${cfg};
  const EXT_ID = 'agy-powertools-mods-chat-images';
  const STATE_KEY = '__ptmodChatImagesState';
  const prev = window[STATE_KEY];
  if (prev && prev.apiBase === CFG.apiBase && prev.token === CFG.token && prev.version === CFG.version && prev.active) {
    if (typeof prev.ensureMounted === 'function') prev.ensureMounted();
    return { status: 'already-mounted', cid: prev.cid || '' };
  }
  if (prev && typeof prev.cleanup === 'function') {
    try { prev.cleanup(); } catch {}
  }

  const state = {
    active: true,
    apiBase: CFG.apiBase,
    token: CFG.token,
    version: CFG.version,
    cid: '',
    items: [],
    itemsSig: '',
    filter: 'all',
    search: '',
    sortDesc: true,
    drawerOpen: false,
    lightboxIdx: -1,
    zoomed: false,
    previewItem: null,
    loading: false,
    pollTimer: null,
    toastTimer: null,
    ensureMounted: null,
    cleanup: null,
    openGallery: null,
    scrollToItem: null
  };
  window[STATE_KEY] = state;

  const STYLE_ID = 'ptmod-ci-style';
  const BTN_ID = 'ptmod-ci-topbtn';
  const DRAWER_ID = 'ptmod-ci-drawer';
  const LIGHTBOX_ID = 'ptmod-ci-lightbox';
  const PREVIEW_ID = 'ptmod-ci-preview';

  function getCid() {
    const m = String(location.pathname || '').match(/\\/c\\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : '';
  }

  function fmtSize(bytes) {
    const n = Number(bytes || 0);
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function fmtTime(ms) {
    if (!ms) return '';
    try {
      const d = new Date(ms);
      const pad = v => String(v).padStart(2, '0');
      return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    } catch { return ''; }
  }

  function normPath(p) {
    return String(p || '').replace(/\\\\/g, '/').toLowerCase();
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.ptmod-ci-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--foreground,#e2e8f0);opacity:.82;cursor:pointer;-webkit-app-region:no-drag;transition:background .12s ease,opacity .12s ease;}',
      '.ptmod-ci-btn:hover,.ptmod-ci-btn[data-open="1"]{opacity:1;background:color-mix(in srgb,var(--foreground,#fff) 10%,transparent);}',
      '.ptmod-ci-btn.ptmod-ci-fallback{position:fixed;top:11px;right:196px;z-index:2147483000;background:var(--card,#18181b);border:1px solid var(--border,rgba(255,255,255,.14));}',
      '.ptmod-ci-badge{position:absolute;top:1px;right:1px;min-width:14px;height:14px;padding:0 3px;border-radius:999px;background:var(--primary,#3b82f6);color:#fff;font-size:9.5px;font-weight:600;line-height:14px;text-align:center;pointer-events:none;box-shadow:0 1px 3px rgba(0,0,0,.35);}',
      '.ptmod-ci-drawer{position:fixed;top:46px;right:14px;width:min(520px,calc(100vw - 28px));height:min(780px,calc(100vh - 64px));z-index:2147483500;display:flex;flex-direction:column;overscroll-behavior:contain;border-radius:12px;background:var(--card,var(--background,#14161a));color:var(--foreground,#f1f5f9);border:1px solid var(--border,rgba(255,255,255,.12));box-shadow:0 16px 42px rgba(0,0,0,.42);backdrop-filter:blur(16px);overflow:hidden;font-family:system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei UI",sans-serif;}',
      '.ptmod-ci-hdr{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid var(--border,rgba(255,255,255,.1));}',
      '.ptmod-ci-title{font-size:13px;font-weight:600;display:flex;align-items:center;gap:6px;min-width:0;}',
      '.ptmod-ci-sub{font-size:11px;color:var(--muted-foreground,#94a3b8);font-weight:400;}',
      '.ptmod-ci-actions{display:flex;align-items:center;gap:4px;}',
      '.ptmod-ci-iconbtn{border:1px solid transparent;background:transparent;color:var(--muted-foreground,#94a3b8);border-radius:6px;padding:3px 7px;font-size:11.5px;cursor:pointer;line-height:1.4;}',
      '.ptmod-ci-iconbtn:hover{background:var(--secondary,rgba(255,255,255,.08));color:var(--foreground,#f1f5f9);}',
      '.ptmod-ci-tabs{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:8px 12px 6px;flex-wrap:wrap;}',
      '.ptmod-ci-tab{border:1px solid var(--border,rgba(255,255,255,.12));background:transparent;color:var(--muted-foreground,#94a3b8);border-radius:999px;padding:3px 9px;font-size:11.5px;cursor:pointer;}',
      '.ptmod-ci-tab[data-active="1"]{background:var(--primary,#3b82f6);border-color:var(--primary,#3b82f6);color:#fff;}',
      '.ptmod-ci-search-wrap{flex:0 0 auto;padding:0 12px 8px;border-bottom:1px solid var(--border,rgba(255,255,255,.08));}',
      '.ptmod-ci-search{width:100%;height:28px;padding:0 10px;border-radius:7px;border:1px solid var(--border,rgba(255,255,255,.12));background:color-mix(in srgb,var(--foreground,#fff) 4%,transparent);color:var(--foreground,#f1f5f9);font:inherit;font-size:12px;outline:none;box-sizing:border-box;}',
      '.ptmod-ci-search:focus{border-color:var(--primary,#3b82f6);}',
      '.ptmod-ci-body{flex:1 1 auto;min-height:0;padding:10px 12px;overflow-y:auto;overscroll-behavior:contain;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:max-content;align-content:start;gap:10px;}',
      '.ptmod-ci-empty{grid-column:1 / -1;padding:28px 12px;text-align:center;color:var(--muted-foreground,#94a3b8);font-size:12px;line-height:1.6;}',
      '.ptmod-ci-card{display:flex;flex-direction:column;min-height:190px;border-radius:9px;border:1px solid var(--border,rgba(255,255,255,.1));background:color-mix(in srgb,var(--foreground,#fff) 3%,transparent);overflow:hidden;transition:border-color .14s ease;}',
      '.ptmod-ci-card:hover{border-color:color-mix(in srgb,var(--primary,#3b82f6) 55%,var(--border,rgba(255,255,255,.2)));}',
      '.ptmod-ci-thumb-wrap{flex:0 0 auto;position:relative;width:100%;height:114px;background:rgba(0,0,0,.22);cursor:pointer;overflow:hidden;display:flex;align-items:center;justify-content:center;}',
      '.ptmod-ci-thumb{width:100%;height:100%;object-fit:cover;display:block;}',
      '.ptmod-ci-file-visual{flex:0 0 auto;position:relative;width:100%;height:114px;background:color-mix(in srgb,var(--foreground,#fff) 3.5%,rgba(0,0,0,.2));cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:10px;box-sizing:border-box;text-align:center;}',
      '.ptmod-ci-ext{padding:4px 10px;border-radius:7px;font-size:12.5px;font-weight:700;letter-spacing:.03em;background:rgba(99,102,241,.22);color:#a5b4fc;border:1px solid rgba(129,140,248,.35);}',
      '.ptmod-ci-ext.package{background:rgba(245,158,11,.22);color:#fcd34d;border-color:rgba(251,191,36,.35);}',
      '.ptmod-ci-ext.doc{background:rgba(16,185,129,.22);color:#6ee7b7;border-color:rgba(52,211,153,.35);}',
      '.ptmod-ci-ext.other{background:rgba(148,163,184,.22);color:#cbd5e1;border-color:rgba(148,163,184,.35);}',
      '.ptmod-ci-folder{font-size:10.5px;color:var(--muted-foreground,#94a3b8);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.ptmod-ci-tag{position:absolute;top:6px;left:6px;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:600;background:rgba(15,23,42,.78);color:#e2e8f0;backdrop-filter:blur(4px);}',
      '.ptmod-ci-tag.upload{background:rgba(37,99,235,.85);color:#fff;}',
      '.ptmod-ci-tag.artifact{background:rgba(16,185,129,.85);color:#fff;}',
      '.ptmod-ci-tag.scratch{background:rgba(100,116,139,.85);color:#fff;}',
      '.ptmod-ci-tag.ref{background:rgba(139,92,246,.85);color:#fff;}',
      '.ptmod-ci-meta{flex:0 0 auto;padding:7px 8px 4px;display:flex;flex-direction:column;gap:2px;}',
      '.ptmod-ci-name{font-size:11.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ptmod-ci-info{font-size:10.5px;color:var(--muted-foreground,#94a3b8);display:flex;justify-content:space-between;gap:6px;}',
      '.ptmod-ci-card-btns{flex:0 0 auto;padding:4px 8px 8px;display:flex;gap:5px;}',
      '.ptmod-ci-act{flex:1;border:1px solid var(--border,rgba(255,255,255,.14));background:var(--secondary,rgba(255,255,255,.06));color:var(--foreground,#f1f5f9);border-radius:6px;padding:4px 5px;font-size:11px;cursor:pointer;text-align:center;white-space:nowrap;}',
      '.ptmod-ci-act:hover{border-color:var(--primary,#3b82f6);}',
      '.ptmod-ci-toast{flex:0 0 auto;padding:6px 12px;font-size:11.5px;background:color-mix(in srgb,var(--primary,#3b82f6) 14%,var(--card,#18181b));color:var(--foreground,#f1f5f9);border-top:1px solid var(--border,rgba(255,255,255,.1));}',
      '.ptmod-ci-float-toast{position:fixed;top:52px;right:18px;z-index:2147483645;max-width:360px;padding:8px 12px;border-radius:9px;font-size:12px;background:var(--card,#18181b);color:var(--foreground,#f1f5f9);border:1px solid var(--primary,#3b82f6);box-shadow:0 10px 28px rgba(0,0,0,.45);}',
      '.ptmod-ci-lb{position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.84);backdrop-filter:blur(6px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;}',
      '.ptmod-ci-lb-img{max-width:92vw;max-height:80vh;object-fit:contain;border-radius:8px;box-shadow:0 16px 48px rgba(0,0,0,.6);cursor:zoom-in;transition:transform .15s ease;}',
      '.ptmod-ci-lb-img.zoomed{max-width:none;max-height:none;cursor:zoom-out;}',
      '.ptmod-ci-lb-stage{flex:1;width:100%;display:flex;align-items:center;justify-content:center;overflow:auto;}',
      '.ptmod-ci-lb-bar{margin-top:12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;padding:8px 12px;border-radius:10px;background:rgba(20,22,28,.9);border:1px solid rgba(255,255,255,.14);color:#f8fafc;font-size:12px;}',
      '.ptmod-ci-lb-btn{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#fff;border-radius:6px;padding:4px 10px;font-size:11.5px;cursor:pointer;}',
      '.ptmod-ci-lb-btn:hover{background:rgba(255,255,255,.18);}',
      '.ptmod-ci-pv-box{width:min(860px,92vw);height:min(760px,86vh);display:flex;flex-direction:column;border-radius:12px;background:var(--card,#14161a);color:var(--foreground,#f1f5f9);border:1px solid var(--border,rgba(255,255,255,.16));box-shadow:0 20px 52px rgba(0,0,0,.6);overflow:hidden;}',
      '.ptmod-ci-pv-hdr{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid var(--border,rgba(255,255,255,.12));}',
      '.ptmod-ci-pv-path{font-size:11px;color:var(--muted-foreground,#94a3b8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ptmod-ci-pv-pre{flex:1 1 auto;min-height:0;margin:0;padding:12px 14px;overflow:auto;overscroll-behavior:contain;font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;user-select:text;}',
      '@keyframes ptmodCiPulse{0%,100%{outline:3px solid #3b82f6;box-shadow:0 0 0 6px rgba(59,130,246,.32);}50%{outline:3px solid #60a5fa;box-shadow:0 0 0 10px rgba(96,165,250,.15);}}',
      '.ptmod-ci-highlight{animation:ptmodCiPulse .75s ease 3;border-radius:8px;}'
    ].join('\\n');
    (document.head || document.documentElement).appendChild(style);
  }

  function scanDomImages() {
    const out = [];
    const imgs = document.querySelectorAll('img');
    for (const img of imgs) {
      if (img.closest('[data-agy-ext-root]')) continue;
      if (img.closest('[contenteditable="true"], form')) continue;
      const src = img.getAttribute('src') || '';
      if (!src) continue;
      if (src.includes('/symbols-icons/') || src.includes('gstatic.com/antigravity/logos/')) continue;
      const r = img.getBoundingClientRect();
      const alt = img.getAttribute('alt') || '';
      const isUserMedia = /user uploaded media/i.test(alt) || src.startsWith('data:image/');
      if (!isUserMedia && r.width > 0 && r.height > 0 && r.width < 24 && r.height < 24) continue;
      if (!isUserMedia && img.naturalWidth > 0 && img.naturalWidth < 24 && img.naturalHeight < 24) continue;
      out.push({ el: img, src, alt, isUserMedia });
    }
    return out;
  }

  function findDomTarget(item) {
    if (item.kind === 'image') {
      const domImgs = scanDomImages();
      if (domImgs.length) {
        if (item.name) {
          const exact = domImgs.find(d => d.src.includes(encodeURIComponent(item.name)) || d.src.includes(item.name) || d.alt.includes(item.name));
          if (exact) return exact.el;
        }
        if (item.source === 'dom' && item.domSrc) {
          const bySrc = domImgs.find(d => d.src === item.domSrc);
          if (bySrc) return bySrc.el;
        }
        if (item.source === 'upload') {
          const uploads = domImgs.filter(d => d.isUserMedia);
          if (uploads.length > 0) {
            const totalUploads = state.items.filter(x => x.source === 'upload').length;
            if (typeof item.sourceIndex === 'number' && totalUploads > 0) {
              const offsetFromEnd = totalUploads - 1 - item.sourceIndex;
              const idx = uploads.length - 1 - offsetFromEnd;
              if (idx >= 0 && idx < uploads.length) return uploads[idx].el;
            }
            return uploads[uploads.length - 1].el;
          }
        }
      }
    }

    const wantFull = normPath(item.displayPath || '');
    const wantName = String(item.name || '').toLowerCase();
    const btns = [...document.querySelectorAll('button[title], a[href^="file:"]')].filter(el => !el.closest('[data-agy-ext-root]'));
    if (wantFull) {
      for (let i = btns.length - 1; i >= 0; i--) {
        const t = normPath(btns[i].getAttribute('title') || btns[i].getAttribute('href') || '');
        if (t === wantFull || t.endsWith('/' + wantFull.replace(/^file:\\/\\/\\//, ''))) return btns[i];
      }
    }
    if (wantName) {
      for (let i = btns.length - 1; i >= 0; i--) {
        const t = normPath(btns[i].getAttribute('title') || btns[i].textContent || '');
        if (t.endsWith('/' + wantName) || t === wantName) return btns[i];
      }
    }
    return null;
  }

  function showToast(msg) {
    const drawer = document.getElementById(DRAWER_ID);
    if (drawer) {
      let toast = drawer.querySelector('.ptmod-ci-toast');
      if (!toast) {
        toast = document.createElement('div');
        toast.className = 'ptmod-ci-toast';
        drawer.appendChild(toast);
      }
      toast.textContent = msg;
      clearTimeout(state.toastTimer);
      state.toastTimer = setTimeout(() => { toast.remove(); }, 3500);
      return;
    }
    let ft = document.getElementById('ptmod-ci-float-toast');
    if (!ft) {
      ft = document.createElement('div');
      ft.id = 'ptmod-ci-float-toast';
      ft.className = 'ptmod-ci-float-toast';
      ft.setAttribute('data-agy-ext-root', EXT_ID);
      document.body.appendChild(ft);
    }
    ft.textContent = msg;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { ft.remove(); }, 3500);
  }

  function scrollToItem(item) {
    const target = findDomTarget(item);
    if (!target) {
      showToast('该历史项当前未渲染在页面 DOM 中，可直接预览或点「打开位置」。');
      return false;
    }
    if (window.innerWidth < 1100 && state.drawerOpen) {
      state.drawerOpen = false;
      renderDrawer();
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const box = target.tagName === 'IMG' ? (target.parentElement || target) : target;
    box.classList.remove('ptmod-ci-highlight');
    void box.offsetWidth;
    box.classList.add('ptmod-ci-highlight');
    setTimeout(() => { box.classList.remove('ptmod-ci-highlight'); }, 2400);
    return true;
  }
  state.scrollToItem = scrollToItem;

  async function revealItem(item) {
    if (!state.cid || (!item.id && !item.relPath && !item.displayPath)) return;
    try {
      await fetch(state.apiBase + '/api/reveal?token=' + encodeURIComponent(state.token), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cid: state.cid, id: item.id, relPath: item.relPath, displayPath: item.displayPath })
      });
    } catch {
      showToast('打开文件夹失败，请确认 sidecar 服务运行正常。');
    }
  }

  async function copyText(txt, okMsg) {
    try {
      await navigator.clipboard.writeText(String(txt || ''));
      showToast(okMsg || '已复制到剪贴板');
    } catch {
      showToast('复制失败');
    }
  }

  async function fetchImages(forceRender = false) {
    const cid = getCid();
    const cidChanged = cid !== state.cid;
    state.cid = cid;
    if (cidChanged) {
      state.search = '';
      state.filter = 'all';
      closeLightbox();
      closePreview();
      const drawer = document.getElementById(DRAWER_ID);
      const inp = drawer?.querySelector('.ptmod-ci-search');
      if (inp) inp.value = '';
      const body = drawer?.querySelector('.ptmod-ci-body');
      if (body) body.scrollTop = 0;
    }
    if (!cid) {
      const changed = state.items.length > 0 || cidChanged;
      state.items = [];
      state.itemsSig = '';
      updateBadge();
      if (state.drawerOpen && (changed || forceRender)) renderDrawer();
      return;
    }
    state.loading = true;
    let nextItems = [];
    try {
      const resp = await fetch(state.apiBase + '/api/resources?cid=' + encodeURIComponent(cid) + (forceRender ? '&fresh=1' : '') + '&token=' + encodeURIComponent(state.token));
      const data = await resp.json();
      const diskItems = Array.isArray(data?.items) ? data.items.map(it => {
        const fileParam = it.relPath ? ('&rel=' + encodeURIComponent(it.relPath)) : ('&id=' + encodeURIComponent(it.id));
        return {
          ...it,
          url: it.kind === 'image'
            ? (state.apiBase + '/api/file?cid=' + encodeURIComponent(cid) + fileParam + '&token=' + encodeURIComponent(state.token))
            : ''
        };
      }) : [];

      const domImgs = scanDomImages();
      const seenNames = new Set(diskItems.map(x => x.name));
      let extraIdx = 0;
      for (const d of domImgs) {
        if (d.isUserMedia && diskItems.some(x => x.source === 'upload')) continue;
        const cleanUrl = d.src.split('?')[0];
        const guessName = cleanUrl.split('/').pop() || ('页面图片-' + (++extraIdx));
        if (seenNames.has(guessName)) continue;
        diskItems.push({
          id: 'dom:' + (++extraIdx),
          name: d.alt || guessName,
          ext: 'IMG',
          kind: 'image',
          relPath: '',
          source: 'dom',
          domSrc: d.src,
          url: d.src,
          size: 0,
          mtimeMs: 0
        });
      }
      nextItems = diskItems;
    } catch {
      nextItems = scanDomImages().map((d, idx) => ({
        id: 'dom:' + idx,
        name: d.alt || ('图片 ' + (idx + 1)),
        ext: 'IMG',
        kind: 'image',
        relPath: '',
        source: 'dom',
        domSrc: d.src,
        url: d.src,
        size: 0,
        mtimeMs: 0
      }));
    } finally {
      state.loading = false;
      const nextSig = cid + '::' + nextItems.map(x => x.id + ':' + x.mtimeMs + ':' + x.size).join('|');
      const changed = nextSig !== state.itemsSig || cidChanged;
      state.items = nextItems;
      state.itemsSig = nextSig;
      updateBadge();
      if (state.drawerOpen && (changed || forceRender || !document.getElementById(DRAWER_ID))) {
        renderDrawer();
      }
    }
  }

  function filteredItems() {
    const q = state.search.trim().toLowerCase();
    let base = state.filter === 'all' ? state.items : state.items.filter(x => x.kind === state.filter);
    if (q) {
      base = base.filter(x =>
        String(x.name || '').toLowerCase().includes(q) ||
        String(x.folderHint || '').toLowerCase().includes(q) ||
        String(x.ext || '').toLowerCase().includes(q)
      );
    }
    return state.sortDesc ? [...base].reverse() : base;
  }

  function closeLightbox() {
    state.lightboxIdx = -1;
    state.zoomed = false;
    const lb = document.getElementById(LIGHTBOX_ID);
    if (lb) lb.remove();
  }

  function closePreview() {
    state.previewItem = null;
    const pv = document.getElementById(PREVIEW_ID);
    if (pv) pv.remove();
  }

  async function openCodePreview(item) {
    if (!item.previewable || !state.cid) return;
    state.previewItem = item;
    let pv = document.getElementById(PREVIEW_ID);
    if (!pv) {
      pv = document.createElement('div');
      pv.id = PREVIEW_ID;
      pv.className = 'ptmod-ci-lb';
      pv.setAttribute('data-agy-ext-root', EXT_ID);
      pv.addEventListener('click', e => { if (e.target === pv) closePreview(); });
      document.body.appendChild(pv);
    }
    pv.replaceChildren();

    const box = document.createElement('div');
    box.className = 'ptmod-ci-pv-box';

    const hdr = document.createElement('div');
    hdr.className = 'ptmod-ci-pv-hdr';
    const left = document.createElement('div');
    left.style.minWidth = '0';
    const t = document.createElement('div');
    t.style.fontWeight = '600';
    t.style.fontSize = '13px';
    t.textContent = item.name + (item.size ? ' (' + fmtSize(item.size) + ')' : '');
    const p = document.createElement('div');
    p.className = 'ptmod-ci-pv-path';
    p.textContent = item.displayPath || item.folderHint || '';
    left.appendChild(t);
    left.appendChild(p);
    hdr.appendChild(left);

    const btns = document.createElement('div');
    btns.style.display = 'flex';
    btns.style.gap = '6px';
    btns.style.flexShrink = '0';
    const mkBtn = (txt, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ptmod-ci-lb-btn';
      b.textContent = txt;
      b.addEventListener('click', fn);
      return b;
    };

    const pre = document.createElement('pre');
    pre.className = 'ptmod-ci-pv-pre';
    pre.textContent = '正在加载文件内容…';

    btns.appendChild(mkBtn('复制内容', () => { void copyText(pre.textContent, '已复制源码内容'); }));
    if (item.displayPath) btns.appendChild(mkBtn('复制路径', () => { void copyText(item.displayPath, '已复制文件路径'); }));
    btns.appendChild(mkBtn('打开位置', () => { void revealItem(item); }));
    btns.appendChild(mkBtn('关闭 (Esc)', closePreview));
    hdr.appendChild(btns);

    box.appendChild(hdr);
    box.appendChild(pre);
    pv.appendChild(box);

    try {
      const r = await fetch(state.apiBase + '/api/preview?cid=' + encodeURIComponent(state.cid) + '&id=' + encodeURIComponent(item.id) + '&token=' + encodeURIComponent(state.token));
      const data = await r.json();
      if (data.ok) {
        pre.textContent = data.text + (data.truncated ? '\\n\\n... [仅预览前 256 KB]' : '');
      } else {
        pre.textContent = data.error || '读取失败';
      }
    } catch {
      pre.textContent = '加载失败';
    }
  }

  function openLightbox(item) {
    const imgList = filteredItems().filter(x => x.kind === 'image');
    const idx = imgList.findIndex(x => x.id === item.id);
    if (!imgList.length || idx < 0) return;
    state.lightboxIdx = idx;
    state.zoomed = false;
    renderLightbox(imgList);
  }

  function renderLightbox(imgList) {
    const list = imgList || filteredItems().filter(x => x.kind === 'image');
    const item = list[state.lightboxIdx];
    if (!item) { closeLightbox(); return; }
    let lb = document.getElementById(LIGHTBOX_ID);
    if (!lb) {
      lb = document.createElement('div');
      lb.id = LIGHTBOX_ID;
      lb.className = 'ptmod-ci-lb';
      lb.setAttribute('data-agy-ext-root', EXT_ID);
      document.body.appendChild(lb);
    }
    lb.replaceChildren();

    const stage = document.createElement('div');
    stage.className = 'ptmod-ci-lb-stage';
    stage.addEventListener('click', e => { if (e.target === stage) closeLightbox(); });

    const img = document.createElement('img');
    img.className = 'ptmod-ci-lb-img' + (state.zoomed ? ' zoomed' : '');
    img.src = item.url;
    img.alt = item.name;
    img.addEventListener('click', e => {
      e.stopPropagation();
      state.zoomed = !state.zoomed;
      img.className = 'ptmod-ci-lb-img' + (state.zoomed ? ' zoomed' : '');
    });
    stage.appendChild(img);
    lb.appendChild(stage);

    const bar = document.createElement('div');
    bar.className = 'ptmod-ci-lb-bar';

    const label = document.createElement('span');
    label.textContent = (state.lightboxIdx + 1) + '/' + list.length + ' · ' + item.name + (item.size ? ' (' + fmtSize(item.size) + ')' : '');
    bar.appendChild(label);

    const mkBtn = (txt, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ptmod-ci-lb-btn';
      b.textContent = txt;
      b.addEventListener('click', e => { e.stopPropagation(); fn(); });
      return b;
    };

    bar.appendChild(mkBtn('上一张', () => { state.lightboxIdx = (state.lightboxIdx - 1 + list.length) % list.length; renderLightbox(list); }));
    bar.appendChild(mkBtn('下一张', () => { state.lightboxIdx = (state.lightboxIdx + 1) % list.length; renderLightbox(list); }));
    bar.appendChild(mkBtn('定位消息', () => { closeLightbox(); scrollToItem(item); }));
    if (item.relPath || item.displayPath) bar.appendChild(mkBtn('打开位置', () => { void revealItem(item); }));
    bar.appendChild(mkBtn('关闭 (Esc)', closeLightbox));
    lb.appendChild(bar);
  }

  function sourceLabel(src) {
    if (src === 'upload') return '上传';
    if (src === 'artifact') return '产物';
    if (src === 'scratch') return '临时';
    if (src === 'ref') return '引用';
    return '页面';
  }

  function renderBodyOnly() {
    const drawer = document.getElementById(DRAWER_ID);
    if (!drawer) return;
    const body = drawer.querySelector('.ptmod-ci-body');
    if (!body) return;
    const prevScrollTop = body.scrollTop || 0;
    body.replaceChildren();

    const list = filteredItems();
    if (!state.cid) {
      const emp = document.createElement('div');
      emp.className = 'ptmod-ci-empty';
      emp.textContent = '当前未进入具体会话页面，打开任意历史会话后即可查看该会话全部资源。';
      body.appendChild(emp);
      return;
    }
    if (list.length === 0) {
      const emp = document.createElement('div');
      emp.className = 'ptmod-ci-empty';
      emp.textContent = state.loading ? '正在加载当前会话文件…' : '暂无匹配的图片、安装包或代码文件。';
      body.appendChild(emp);
      return;
    }

    for (const item of list) {
      const card = document.createElement('div');
      card.className = 'ptmod-ci-card';

      if (item.kind === 'image') {
        const wrap = document.createElement('div');
        wrap.className = 'ptmod-ci-thumb-wrap';
        wrap.addEventListener('click', () => openLightbox(item));
        const img = document.createElement('img');
        img.className = 'ptmod-ci-thumb';
        img.loading = 'lazy';
        img.src = item.url;
        img.alt = item.name;
        wrap.appendChild(img);

        const tag = document.createElement('span');
        tag.className = 'ptmod-ci-tag ' + (item.source || '');
        tag.textContent = sourceLabel(item.source);
        wrap.appendChild(tag);
        card.appendChild(wrap);
      } else {
        const box = document.createElement('div');
        box.className = 'ptmod-ci-file-visual';
        box.title = item.displayPath || item.name;
        box.addEventListener('click', () => {
          if (item.previewable) void openCodePreview(item);
          else void revealItem(item);
        });

        const tag = document.createElement('span');
        tag.className = 'ptmod-ci-tag ' + (item.source || '');
        tag.textContent = sourceLabel(item.source);
        box.appendChild(tag);

        const ext = document.createElement('span');
        ext.className = 'ptmod-ci-ext ' + (item.kind || '');
        ext.textContent = item.ext || 'FILE';
        box.appendChild(ext);

        const fld = document.createElement('div');
        fld.className = 'ptmod-ci-folder';
        fld.textContent = item.folderHint || '';
        box.appendChild(fld);
        card.appendChild(box);
      }

      const meta = document.createElement('div');
      meta.className = 'ptmod-ci-meta';
      const nm = document.createElement('div');
      nm.className = 'ptmod-ci-name';
      nm.title = item.displayPath || item.name;
      nm.textContent = item.name;
      const info = document.createElement('div');
      info.className = 'ptmod-ci-info';
      const tSpan = document.createElement('span');
      tSpan.textContent = fmtTime(item.mtimeMs) || '-';
      const sSpan = document.createElement('span');
      sSpan.textContent = fmtSize(item.size) || '';
      info.appendChild(tSpan);
      info.appendChild(sSpan);
      meta.appendChild(nm);
      meta.appendChild(info);
      card.appendChild(meta);

      const btns = document.createElement('div');
      btns.className = 'ptmod-ci-card-btns';

      const locBtn = document.createElement('button');
      locBtn.type = 'button';
      locBtn.className = 'ptmod-ci-act';
      locBtn.textContent = '定位';
      locBtn.title = '定位到对话中的对应位置';
      locBtn.addEventListener('click', () => { scrollToItem(item); });
      btns.appendChild(locBtn);

      if (item.previewable) {
        const pvBtn = document.createElement('button');
        pvBtn.type = 'button';
        pvBtn.className = 'ptmod-ci-act';
        pvBtn.textContent = '查看';
        pvBtn.title = '预览代码或文本内容';
        pvBtn.addEventListener('click', () => { void openCodePreview(item); });
        btns.appendChild(pvBtn);
      }

      if (item.relPath || item.displayPath) {
        const revBtn = document.createElement('button');
        revBtn.type = 'button';
        revBtn.className = 'ptmod-ci-act';
        revBtn.textContent = '文件夹';
        revBtn.title = item.displayPath || '在文件管理器中打开';
        revBtn.addEventListener('click', () => { void revealItem(item); });
        btns.appendChild(revBtn);
      }

      card.appendChild(btns);
      body.appendChild(card);
    }

    if (prevScrollTop > 0) body.scrollTop = prevScrollTop;
  }

  function renderDrawer() {
    let drawer = document.getElementById(DRAWER_ID);
    if (!state.drawerOpen) {
      if (drawer) drawer.remove();
      updateButtonState();
      return;
    }

    if (!drawer) {
      drawer = document.createElement('div');
      drawer.id = DRAWER_ID;
      drawer.className = 'ptmod-ci-drawer';
      drawer.setAttribute('data-agy-ext-root', EXT_ID);

      const hdr = document.createElement('div');
      hdr.className = 'ptmod-ci-hdr';
      const title = document.createElement('div');
      title.className = 'ptmod-ci-title';
      const titleText = document.createElement('span');
      titleText.textContent = '当前会话文件墙';
      const sub = document.createElement('span');
      sub.className = 'ptmod-ci-sub';
      title.appendChild(titleText);
      title.appendChild(sub);
      hdr.appendChild(title);

      const acts = document.createElement('div');
      acts.className = 'ptmod-ci-actions';
      const sortBtn = document.createElement('button');
      sortBtn.type = 'button';
      sortBtn.className = 'ptmod-ci-iconbtn ptmod-ci-sortbtn';
      sortBtn.addEventListener('click', () => { state.sortDesc = !state.sortDesc; renderDrawer(); });
      const refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'ptmod-ci-iconbtn';
      refBtn.textContent = '刷新';
      refBtn.addEventListener('click', () => { void fetchImages(true); });
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ptmod-ci-iconbtn';
      closeBtn.textContent = '关闭';
      closeBtn.addEventListener('click', () => { state.drawerOpen = false; renderDrawer(); });
      acts.appendChild(sortBtn);
      acts.appendChild(refBtn);
      acts.appendChild(closeBtn);
      hdr.appendChild(acts);
      drawer.appendChild(hdr);

      const tabs = document.createElement('div');
      tabs.className = 'ptmod-ci-tabs';
      drawer.appendChild(tabs);

      const sw = document.createElement('div');
      sw.className = 'ptmod-ci-search-wrap';
      const inp = document.createElement('input');
      inp.type = 'search';
      inp.className = 'ptmod-ci-search';
      inp.placeholder = '按文件名、扩展名或目录过滤…';
      inp.value = state.search;
      inp.addEventListener('input', () => {
        state.search = inp.value;
        renderBodyOnly();
      });
      sw.appendChild(inp);
      drawer.appendChild(sw);

      const body = document.createElement('div');
      body.className = 'ptmod-ci-body';
      drawer.appendChild(body);
      document.body.appendChild(drawer);
    }

    const sub = drawer.querySelector('.ptmod-ci-sub');
    if (sub) sub.textContent = '(' + state.items.length + ')';
    const sortBtn = drawer.querySelector('.ptmod-ci-sortbtn');
    if (sortBtn) sortBtn.textContent = state.sortDesc ? '最新在前' : '最早在前';

    const tabs = drawer.querySelector('.ptmod-ci-tabs');
    if (tabs) {
      tabs.replaceChildren();
      const counts = {
        all: state.items.length,
        image: state.items.filter(x => x.kind === 'image').length,
        package: state.items.filter(x => x.kind === 'package').length,
        code: state.items.filter(x => x.kind === 'code').length,
        doc: state.items.filter(x => x.kind === 'doc').length,
        other: state.items.filter(x => x.kind === 'other').length
      };
      if (state.filter === 'other' && counts.other === 0) state.filter = 'all';
      const tabDefs = [
        ['all', '全部 (' + counts.all + ')'],
        ['image', '图片 (' + counts.image + ')'],
        ['package', '安装包 (' + counts.package + ')'],
        ['code', '代码 (' + counts.code + ')'],
        ['doc', '文档 (' + counts.doc + ')']
      ];
      if (counts.other > 0) tabDefs.push(['other', '其他 (' + counts.other + ')']);
      for (const [key, label] of tabDefs) {
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.className = 'ptmod-ci-tab';
        tb.setAttribute('data-active', state.filter === key ? '1' : '0');
        tb.textContent = label;
        tb.addEventListener('click', () => { state.filter = key; renderDrawer(); });
        tabs.appendChild(tb);
      }
    }

    renderBodyOnly();
    updateButtonState();
  }

  function updateButtonState() {
    const btn = document.getElementById(BTN_ID);
    if (!btn) return;
    btn.setAttribute('data-open', state.drawerOpen ? '1' : '0');
  }

  function updateBadge() {
    const btn = document.getElementById(BTN_ID);
    if (!btn) return;
    let badge = btn.querySelector('.ptmod-ci-badge');
    const n = state.items.length;
    if (n <= 0) {
      if (badge) badge.remove();
      return;
    }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'ptmod-ci-badge';
      btn.appendChild(badge);
    }
    badge.textContent = n > 99 ? '99+' : String(n);
  }

  function createGalleryIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', '3');
    rect.setAttribute('y', '4');
    rect.setAttribute('width', '18');
    rect.setAttribute('height', '16');
    rect.setAttribute('rx', '2');
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '8.5');
    circle.setAttribute('cy', '9.5');
    circle.setAttribute('r', '1.5');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'm21 15-5-5L5 20');
    svg.appendChild(rect);
    svg.appendChild(circle);
    svg.appendChild(path);
    return svg;
  }

  function ensureButton() {
    ensureStyle();
    const moreBtn = document.querySelector('button[aria-label="More actions"]');
    const targetParent = moreBtn?.parentElement || document.querySelector('button[aria-label="Toggle Overview Panel"]')?.parentElement;
    let btn = document.getElementById(BTN_ID);
    if (!btn) {
      btn = document.createElement('button');
      btn.id = BTN_ID;
      btn.type = 'button';
      btn.setAttribute('aria-label', '当前会话文件墙 (Alt+I)');
      btn.setAttribute('title', '当前会话文件墙 (Alt+I)');
      btn.setAttribute('data-agy-ext-root', EXT_ID);
      btn.className = 'ptmod-ci-btn';
      btn.appendChild(createGalleryIcon());
      btn.addEventListener('click', () => {
        state.drawerOpen = !state.drawerOpen;
        if (state.drawerOpen) void fetchImages(true);
        else renderDrawer();
      });
    }
    if (targetParent) {
      btn.className = 'ptmod-ci-btn';
      if (btn.parentElement !== targetParent) {
        const firstChild = targetParent.firstElementChild;
        if (firstChild) targetParent.insertBefore(btn, firstChild);
        else targetParent.appendChild(btn);
      }
    } else if (!btn.parentElement) {
      btn.className = 'ptmod-ci-btn ptmod-ci-fallback';
      document.body.appendChild(btn);
    }
    updateBadge();
    updateButtonState();
  }

  const onKeyDown = e => {
    if (e.key === 'Escape') {
      if (state.previewItem) { closePreview(); return; }
      if (state.lightboxIdx >= 0) { closeLightbox(); return; }
      if (state.drawerOpen) { state.drawerOpen = false; renderDrawer(); return; }
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && String(e.key).toLowerCase() === 'i') {
      e.preventDefault();
      state.drawerOpen = !state.drawerOpen;
      if (state.drawerOpen) void fetchImages(true);
      else renderDrawer();
    }
    if (state.lightboxIdx >= 0) {
      const imgList = filteredItems().filter(x => x.kind === 'image');
      if (e.key === 'ArrowLeft' && imgList.length) {
        state.lightboxIdx = (state.lightboxIdx - 1 + imgList.length) % imgList.length;
        renderLightbox(imgList);
      }
      if (e.key === 'ArrowRight' && imgList.length) {
        state.lightboxIdx = (state.lightboxIdx + 1) % imgList.length;
        renderLightbox(imgList);
      }
    }
  };
  document.addEventListener('keydown', onKeyDown);

  state.ensureMounted = () => {
    ensureButton();
    const curCid = getCid();
    if (curCid !== state.cid) {
      void fetchImages();
    }
  };
  state.openGallery = () => {
    state.drawerOpen = true;
    void fetchImages(true);
  };
  state.cleanup = () => {
    state.active = false;
    clearInterval(state.pollTimer);
    document.removeEventListener('keydown', onKeyDown);
    document.getElementById(BTN_ID)?.remove();
    document.getElementById(DRAWER_ID)?.remove();
    document.getElementById(LIGHTBOX_ID)?.remove();
    document.getElementById(PREVIEW_ID)?.remove();
    document.getElementById('ptmod-ci-float-toast')?.remove();
    document.getElementById(STYLE_ID)?.remove();
  };

  ensureButton();
  void fetchImages();
  state.pollTimer = setInterval(() => {
    if (!state.active) return;
    ensureButton();
    const curCid = getCid();
    if (curCid !== state.cid || state.drawerOpen) {
      void fetchImages();
    }
  }, 4000);

  return { status: 'mounted', cid: getCid() };
})()`;
}

import {
  buildSharedUiScript,
  FILTERS_OPEN_KEY,
  LANG_STORAGE_KEY,
  mergeI18n,
  PLUGIN_VERSION,
  SORT_MODE_KEY
} from './shared-ui.mjs';

const DRAWER_I18N = mergeI18n({
  zh: {
    drawerTitle: '当前会话文件墙',
    btnTip: '当前会话文件墙 (Alt+I)',
    close: '关闭',
    srcDom: '页面',
    noCid: '当前未进入具体会话页面，打开任意历史会话后即可查看该会话全部资源。',
    loading: '正在加载当前会话文件…',
    empty: '暂无匹配的图片、安装包或代码文件。',
    actJump: '定位',
    actJumpTip: '定位到对话中的对应位置',
    actView: '查看',
    actViewTip: '预览代码或文本内容',
    actPlay: '播放',
    actPlayTip: '站内播放音视频',
    actPath: '路径',
    actPathTip: '复制文件完整路径',
    actFolder: '文件夹',
    actFolderTip: '在文件管理器中打开',
    jumpMissing: '该历史项当前未渲染在页面 DOM 中，可直接预览或点「文件夹」。',
    revealFail: '打开文件夹失败，请确认 sidecar 服务运行正常。',
    copiedText: '已复制源码内容',
    lbJump: '定位消息',
    lbFolder: '打开位置',
    lbClose: '关闭 (Esc)',
    pvLoading: '正在加载文件内容…',
    pvBinary: '检测到二进制内容，无法以纯文本预览，可点击「打开位置」查看原文件。',
    pvReadFail: '读取失败',
    pvLoadFail: '加载失败',
    pvTruncated: '\n\n... [仅预览前 256 KB，UTF-8 安全边界截断]',
    pvTruncatedTail: '\n\n... [仅预览后 256 KB，UTF-8 安全边界截断]',
    langSwitch: 'EN'
  },
  en: {
    drawerTitle: 'Chat File Wall',
    btnTip: 'Chat File Wall (Alt+I)',
    close: 'Close',
    srcDom: 'Page',
    noCid: 'Open any conversation to inspect all of its images, installers, code, and docs.',
    loading: 'Scanning conversation resources…',
    empty: 'No matching images, packages, or source files.',
    actJump: 'Jump',
    actJumpTip: 'Scroll to message in conversation',
    actView: 'View',
    actViewTip: 'Preview source or text',
    actPlay: 'Play',
    actPlayTip: 'Play audio/video',
    actPath: 'Path',
    actPathTip: 'Copy full file path',
    actFolder: 'Folder',
    actFolderTip: 'Reveal in file manager',
    jumpMissing: 'This historical item is not currently mounted in the DOM. Preview it or click "Folder".',
    revealFail: 'Failed to open folder; ensure the sidecar service is running.',
    copiedText: 'Source content copied',
    lbJump: 'Locate',
    lbFolder: 'Folder',
    lbClose: 'Close (Esc)',
    pvLoading: 'Loading file preview…',
    pvBinary: 'Binary content detected; cannot preview as plain text. Click "Folder" to open locally.',
    pvReadFail: 'Failed to read file',
    pvLoadFail: 'Failed to load preview',
    pvTruncated: '\n\n... [Preview capped at first 256 KB]',
    pvTruncatedTail: '\n\n... [Preview capped at last 256 KB]',
    langSwitch: '中'
  }
});

export function buildInjectScript({ apiBase, token, version = PLUGIN_VERSION }) {
  const cfg = JSON.stringify({ apiBase, token, version });
  const i18nJson = JSON.stringify(DRAWER_I18N);
  const sharedScript = buildSharedUiScript();
  return `(() => {
  const CFG = ${cfg};
  const EXT_ID = 'agy-powertools-mods-chat-images';
  const STATE_KEY = '__ptmodChatImagesState';
  const LANG_STORAGE_KEY = ${JSON.stringify(LANG_STORAGE_KEY)};
  const FILTERS_OPEN_KEY = ${JSON.stringify(FILTERS_OPEN_KEY)};
  const SORT_MODE_KEY = ${JSON.stringify(SORT_MODE_KEY)};
  const I18N = ${i18nJson};
  ${sharedScript}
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
    lang: readLangStorage(LANG_STORAGE_KEY),
    cid: '',
    items: [],
    itemsSig: '',
    filter: 'all',
    sourceFilter: 'all',
    extFilter: 'all',
    folderFilter: 'all',
    timeFilter: 'all',
    sizeFilter: 'all',
    previewOnly: false,
    search: '',
    sortMode: readSortStorage(SORT_MODE_KEY),
    filtersOpen: readBoolStorage(FILTERS_OPEN_KEY, true),
    drawerOpen: false,
    lightboxIdx: -1,
    zoomed: false,
    previewItem: null,
    mediaItem: null,
    loading: false,
    pollTimer: null,
    toastTimer: null,
    ensureMounted: null,
    cleanup: null,
    openGallery: null,
    scrollToItem: null
  };
  window[STATE_KEY] = state;

  function tr(key, vars) {
    return translateKey(I18N, state.lang, key, vars);
  }

  function curFolderLabel(raw) {
    return folderLabel(raw, state.lang, tr('convRoot'));
  }

  function detectThemeMode() {
    try {
      const bg = getComputedStyle(document.body).backgroundColor || '';
      const m = bg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/i);
      if (m) {
        const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
        return lum >= 140 ? 'light' : 'dark';
      }
      if (document.body.classList.contains('dark') || document.documentElement.classList.contains('dark')) {
        return 'dark';
      }
    } catch {}
    return 'dark';
  }

  const STYLE_ID = 'ptmod-ci-style';
  const BTN_ID = 'ptmod-ci-topbtn';
  const DRAWER_ID = 'ptmod-ci-drawer';
  const LIGHTBOX_ID = 'ptmod-ci-lightbox';
  const PREVIEW_ID = 'ptmod-ci-preview';
  const MEDIA_ID = 'ptmod-ci-media';

  function getCid() {
    const m = String(location.pathname || '').match(/\\/c\\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : '';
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
      '.ptmod-ci-drawer{position:fixed;top:46px;right:14px;width:min(540px,calc(100vw - 28px));height:min(780px,calc(100vh - 64px));z-index:2147483500;display:flex;flex-direction:column;overscroll-behavior:contain;border-radius:12px;background:var(--card,var(--background,#14161a));color:var(--foreground,#f1f5f9);border:1px solid var(--border,rgba(255,255,255,.12));box-shadow:0 16px 42px rgba(0,0,0,.42);backdrop-filter:blur(16px);overflow:hidden;font-family:system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei UI",sans-serif;}',
      '.ptmod-ci-hdr{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid var(--border,rgba(255,255,255,.1));}',
      '.ptmod-ci-title{font-size:13px;font-weight:600;display:flex;align-items:center;gap:6px;min-width:0;}',
      '.ptmod-ci-sub{font-size:11px;color:var(--muted-foreground,#94a3b8);font-weight:400;}',
      '.ptmod-ci-actions{display:flex;align-items:center;gap:4px;}',
      '.ptmod-ci-iconbtn{border:1px solid transparent;background:transparent;color:var(--muted-foreground,#94a3b8);border-radius:6px;padding:3px 7px;font-size:11.5px;cursor:pointer;line-height:1.4;}',
      '.ptmod-ci-iconbtn:hover{background:var(--secondary,rgba(255,255,255,.08));color:var(--foreground,#f1f5f9);}',
      '.ptmod-ci-tabs{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:8px 12px 6px;flex-wrap:wrap;}',
      '.ptmod-ci-tab{border:1px solid var(--border,rgba(255,255,255,.12));background:transparent;color:var(--muted-foreground,#94a3b8);border-radius:999px;padding:3px 9px;font-size:11.5px;cursor:pointer;}',
      '.ptmod-ci-tab[data-active="1"]{background:var(--primary,#3b82f6);border-color:var(--primary,#3b82f6);color:#fff;}',
      '.ptmod-ci-search-wrap{flex:0 0 auto;display:flex;gap:6px;align-items:center;padding:0 12px 8px;}',
      '.ptmod-ci-search{flex:1;min-width:0;height:28px;padding:0 10px;border-radius:7px;border:1px solid var(--border,rgba(255,255,255,.12));background:color-mix(in srgb,var(--foreground,#fff) 4%,transparent);color:var(--foreground,#f1f5f9);font:inherit;font-size:12px;outline:none;box-sizing:border-box;}',
      '.ptmod-ci-search:focus,.ptmod-ci-srcsel:focus,.ptmod-ci-fsel:focus,.ptmod-ci-pv-filter:focus{border-color:var(--primary,#3b82f6);}',
      '.ptmod-ci-srcsel,.ptmod-ci-fsel{width:100%;min-width:0;height:26px;padding:0 6px;border-radius:7px;border:1px solid var(--border,rgba(255,255,255,.12));background:var(--card,#1e293b);color:var(--foreground,#f1f5f9);font:inherit;font-size:11px;outline:none;cursor:pointer;box-sizing:border-box;}',
      '.ptmod-ci-ftoggle,.ptmod-ci-resetbtn{flex:0 0 auto;height:28px;padding:0 8px;border-radius:7px;border:1px solid var(--border,rgba(255,255,255,.14));background:transparent;color:var(--muted-foreground,#94a3b8);font:inherit;font-size:11px;cursor:pointer;white-space:nowrap;}',
      '.ptmod-ci-ftoggle:hover,.ptmod-ci-resetbtn:hover{border-color:var(--primary,#3b82f6);color:var(--foreground,#f1f5f9);}',
      '.ptmod-ci-ftoggle[data-open="1"],.ptmod-ci-ftoggle[data-active="1"]{background:color-mix(in srgb,var(--primary,#3b82f6) 16%,transparent);border-color:color-mix(in srgb,var(--primary,#3b82f6) 55%,var(--border,rgba(255,255,255,.14)));color:var(--foreground,#f1f5f9);}',
      '.ptmod-ci-filters{flex:0 0 auto;padding:0 12px 8px;display:flex;flex-direction:column;gap:6px;border-bottom:1px solid var(--border,rgba(255,255,255,.08));}',
      '.ptmod-ci-filters-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}',
      '.ptmod-ci-filters-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:22px;}',
      '.ptmod-ci-pvtoggle{border:1px solid var(--border,rgba(255,255,255,.14));background:transparent;color:var(--muted-foreground,#94a3b8);border-radius:999px;padding:2px 9px;font:inherit;font-size:11px;cursor:pointer;white-space:nowrap;}',
      '.ptmod-ci-pvtoggle:hover{border-color:var(--primary,#3b82f6);color:var(--foreground,#f1f5f9);}',
      '.ptmod-ci-pvtoggle[data-active="1"]{background:var(--primary,#3b82f6);border-color:var(--primary,#3b82f6);color:#fff;}',
      '.ptmod-ci-fstat-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0;}',
      '.ptmod-ci-copyall{border:1px solid var(--border,rgba(255,255,255,.14));background:transparent;color:var(--muted-foreground,#94a3b8);border-radius:999px;padding:2px 8px;font:inherit;font-size:10.5px;cursor:pointer;white-space:nowrap;}',
      '.ptmod-ci-copyall:hover{border-color:var(--primary,#3b82f6);color:var(--foreground,#f1f5f9);}',
      '.ptmod-ci-fstat{font-size:11px;color:var(--muted-foreground,#94a3b8);white-space:nowrap;}',
      '.ptmod-ci-chips{flex:0 0 auto;display:flex;flex-wrap:wrap;gap:5px;padding:6px 12px 8px;border-bottom:1px solid var(--border,rgba(255,255,255,.08));}',
      '.ptmod-ci-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 7px;border-radius:999px;border:1px solid color-mix(in srgb,var(--primary,#3b82f6) 45%,var(--border,rgba(255,255,255,.14)));background:color-mix(in srgb,var(--primary,#3b82f6) 14%,transparent);color:var(--foreground,#f1f5f9);font:inherit;font-size:10.5px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ptmod-ci-chip:hover{border-color:var(--primary,#3b82f6);}',
      '.ptmod-ci-empty-btn{margin-top:10px;border:1px solid var(--border,rgba(255,255,255,.18));background:var(--secondary,rgba(255,255,255,.08));color:var(--foreground,#f1f5f9);border-radius:7px;padding:5px 12px;font:inherit;font-size:11.5px;cursor:pointer;}',
      '.ptmod-ci-empty-btn:hover{border-color:var(--primary,#3b82f6);}',
      '.ptmod-ci-drawer-sep{flex:0 0 auto;border-bottom:1px solid var(--border,rgba(255,255,255,.08));}',
      '.ptmod-ci-body{flex:1 1 auto;min-height:0;padding:10px 12px;overflow-y:auto;overscroll-behavior:contain;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:max-content;align-content:start;gap:10px;}',
      '.ptmod-ci-empty{grid-column:1 / -1;padding:28px 12px;text-align:center;color:var(--muted-foreground,#94a3b8);font-size:12px;line-height:1.6;}',
      '.ptmod-ci-card{display:flex;flex-direction:column;min-height:190px;border-radius:9px;border:1px solid var(--border,rgba(255,255,255,.1));background:color-mix(in srgb,var(--foreground,#fff) 3%,transparent);overflow:hidden;transition:border-color .14s ease;}',
      '.ptmod-ci-card:hover{border-color:color-mix(in srgb,var(--primary,#3b82f6) 55%,var(--border,rgba(255,255,255,.2)));}',
      '.ptmod-ci-thumb-wrap{flex:0 0 auto;position:relative;width:100%;height:114px;background:rgba(0,0,0,.22);cursor:pointer;overflow:hidden;display:flex;align-items:center;justify-content:center;}',
      '.ptmod-ci-thumb{width:100%;height:100%;object-fit:cover;display:block;}',
      '.ptmod-ci-file-visual{flex:0 0 auto;position:relative;width:100%;height:114px;background:color-mix(in srgb,var(--foreground,#fff) 3.5%,rgba(0,0,0,.2));cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:10px;box-sizing:border-box;text-align:center;}',
      '.ptmod-ci-ext{padding:4px 10px;border-radius:7px;font-size:12.5px;font-weight:700;letter-spacing:.03em;background:rgba(99,102,241,.22);color:#a5b4fc;border:1px solid rgba(129,140,248,.35);}',
      '.ptmod-ci-ext.package{background:rgba(245,158,11,.22);color:#fcd34d;border-color:rgba(251,191,36,.35);}',
      '.ptmod-ci-ext.media{background:rgba(236,72,153,.22);color:#f9a8d4;border-color:rgba(244,114,182,.35);}',
      '.ptmod-ci-ext.doc{background:rgba(16,185,129,.22);color:#6ee7b7;border-color:rgba(52,211,153,.35);}',
      '.ptmod-ci-ext.other{background:rgba(148,163,184,.22);color:#cbd5e1;border-color:rgba(148,163,184,.35);}',
      '[data-ptmod-theme="light"] .ptmod-ci-thumb-wrap,[data-ptmod-theme="light"] .ptmod-ci-file-visual{background:rgba(15,23,42,.05);}',
      '[data-ptmod-theme="light"] .ptmod-ci-ext{background:rgba(79,70,229,.12);color:#3730a3;border-color:rgba(79,70,229,.28);}',
      '[data-ptmod-theme="light"] .ptmod-ci-ext.package{background:rgba(217,119,6,.13);color:#92400e;border-color:rgba(217,119,6,.3);}',
      '[data-ptmod-theme="light"] .ptmod-ci-ext.media{background:rgba(190,24,93,.12);color:#9d174d;border-color:rgba(190,24,93,.28);}',
      '[data-ptmod-theme="light"] .ptmod-ci-ext.doc{background:rgba(5,150,105,.12);color:#065f46;border-color:rgba(5,150,105,.28);}',
      '.ptmod-ci-media-player{max-width:90vw;max-height:76vh;width:min(820px,90vw);border-radius:8px;outline:none;background:#000;}',
      '.ptmod-ci-lb-speed{border:1px solid var(--border,rgba(255,255,255,.22));background:rgba(255,255,255,.08);color:inherit;border-radius:6px;padding:4px 6px;font-size:11.5px;cursor:pointer;outline:none;}',
      '.ptmod-ci-img-err{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;width:100%;height:100%;padding:8px;box-sizing:border-box;text-align:center;color:var(--muted-foreground,#94a3b8);font-size:10.5px;}',
      '.ptmod-ci-lb-err{padding:24px 28px;border-radius:10px;background:rgba(20,22,28,.86);border:1px solid rgba(255,255,255,.14);color:#e2e8f0;font-size:13px;}',
      '[data-ptmod-theme="light"] .ptmod-ci-ext.other{background:rgba(71,85,105,.12);color:#334155;border-color:rgba(71,85,105,.26);}',
      '[data-ptmod-theme="light"] .ptmod-ci-srcsel,[data-ptmod-theme="light"] .ptmod-ci-fsel{background:var(--background,#fff);}',
      '[data-ptmod-theme="light"] .ptmod-ci-ftoggle[data-open="1"],[data-ptmod-theme="light"] .ptmod-ci-ftoggle[data-active="1"],[data-ptmod-theme="light"] .ptmod-ci-chip{color:#1e293b;}',
      '.ptmod-ci-folder{font-size:10.5px;color:var(--muted-foreground,#94a3b8);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.ptmod-ci-tag{position:absolute;top:6px;left:6px;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:600;background:rgba(15,23,42,.78);color:#e2e8f0;backdrop-filter:blur(4px);}',
      '.ptmod-ci-tag.upload{background:rgba(37,99,235,.88);color:#fff;}',
      '.ptmod-ci-tag.artifact{background:rgba(5,150,105,.88);color:#fff;}',
      '.ptmod-ci-tag.scratch{background:rgba(71,85,105,.88);color:#fff;}',
      '.ptmod-ci-tag.ref{background:rgba(124,58,237,.88);color:#fff;}',
      '.ptmod-ci-meta{flex:0 0 auto;padding:7px 8px 4px;display:flex;flex-direction:column;gap:2px;}',
      '.ptmod-ci-name{font-size:11.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ptmod-ci-info{font-size:10.5px;color:var(--muted-foreground,#94a3b8);display:flex;justify-content:space-between;gap:6px;}',
      '.ptmod-ci-card-btns{flex:0 0 auto;padding:4px 7px 8px;display:flex;gap:4px;}',
      '.ptmod-ci-act{flex:1;min-width:0;border:1px solid var(--border,rgba(255,255,255,.14));background:var(--secondary,rgba(255,255,255,.06));color:var(--foreground,#f1f5f9);border-radius:6px;padding:4px 3px;font-size:10.5px;cursor:pointer;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ptmod-ci-act:hover{border-color:var(--primary,#3b82f6);}',
      '.ptmod-ci-toast{flex:0 0 auto;padding:6px 12px;font-size:11.5px;background:color-mix(in srgb,var(--primary,#3b82f6) 14%,var(--card,#18181b));color:var(--foreground,#f1f5f9);border-top:1px solid var(--border,rgba(255,255,255,.1));}',
      '.ptmod-ci-float-toast{position:fixed;top:52px;right:18px;z-index:2147483645;max-width:360px;padding:8px 12px;border-radius:9px;font-size:12px;background:var(--card,#18181b);color:var(--foreground,#f1f5f9);border:1px solid var(--primary,#3b82f6);box-shadow:0 10px 28px rgba(0,0,0,.45);}',
      '.ptmod-ci-lb{position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.84);backdrop-filter:blur(6px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;}',
      '.ptmod-ci-lb-img{max-width:92vw;max-height:80vh;object-fit:contain;border-radius:8px;box-shadow:0 16px 48px rgba(0,0,0,.6);cursor:zoom-in;transition:transform .15s ease;}',
      '.ptmod-ci-lb-img.zoomed{max-width:none;max-height:none;cursor:zoom-out;}',
      '.ptmod-ci-lb-stage{flex:1;width:100%;display:flex;align-items:center;justify-content:center;overflow:auto;}',
      '.ptmod-ci-lb-bar{margin-top:12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;padding:8px 12px;border-radius:10px;background:rgba(20,22,28,.9);border:1px solid rgba(255,255,255,.14);color:#f8fafc;font-size:12px;}',
      '.ptmod-ci-lb-btn{border:1px solid var(--border,rgba(255,255,255,.22));background:var(--secondary,rgba(255,255,255,.08));color:inherit;border-radius:6px;padding:4px 10px;font-size:11.5px;cursor:pointer;}',
      '.ptmod-ci-lb-btn:hover{border-color:var(--primary,#3b82f6);}',
      '.ptmod-ci-pv-box{width:min(880px,92vw);height:min(760px,86vh);display:flex;flex-direction:column;border-radius:12px;background:var(--card,#14161a);color:var(--foreground,#f1f5f9);border:1px solid var(--border,rgba(255,255,255,.16));box-shadow:0 20px 52px rgba(0,0,0,.6);overflow:hidden;}',
      '.ptmod-ci-pv-hdr{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid var(--border,rgba(255,255,255,.12));}',
      '.ptmod-ci-pv-path{font-size:11px;color:var(--muted-foreground,#94a3b8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ptmod-ci-pv-bar{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:6px 14px;border-bottom:1px solid var(--border,rgba(255,255,255,.08));}',
      '.ptmod-ci-pv-filter{flex:1;height:26px;padding:0 9px;border-radius:6px;border:1px solid var(--border,rgba(255,255,255,.14));background:color-mix(in srgb,var(--foreground,#fff) 4%,transparent);color:var(--foreground,#f1f5f9);font:inherit;font-size:11.5px;outline:none;}',
      '.ptmod-ci-pv-stat{font-size:11px;color:var(--muted-foreground,#94a3b8);white-space:nowrap;}',
      '.ptmod-ci-pv-scroll{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding:10px 0;}',
      '.ptmod-ci-pv-pre{margin:0;padding:4px 14px;font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;user-select:text;}',
      '.ptmod-ci-pv-line{display:flex;align-items:flex-start;padding:0 14px 0 8px;font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-size:12px;line-height:1.5;user-select:text;}',
      '.ptmod-ci-pv-line:hover{background:color-mix(in srgb,var(--foreground,#fff) 4%,transparent);}',
      '.ptmod-ci-pv-ln{flex:0 0 46px;padding-right:10px;text-align:right;color:var(--muted-foreground,#64748b);user-select:none;font-size:11px;}',
      '.ptmod-ci-pv-lt{flex:1;min-width:0;white-space:pre-wrap;word-break:break-word;}',
      '.ptmod-ci-mark{background:rgba(245,158,11,.35);color:inherit;border-radius:2px;padding:0 1px;}',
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
    const wantRel = normPath(item.relPath || '');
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

    // Fallback: match text/code elements mentioning exact path or filename
    if (wantName && wantName.length >= 4) {
      const nodes = [...document.querySelectorAll('code, a, span, p, li')].filter(
        el => !el.closest('[data-agy-ext-root]') && !el.closest('[contenteditable="true"], form')
      );
      for (let i = nodes.length - 1; i >= 0; i--) {
        const txt = String(nodes[i].textContent || '').trim();
        if (!txt || txt.length > 420) continue;
        const low = normPath(txt);
        if ((wantFull && low.includes(wantFull)) || (wantRel && low.includes(wantRel)) || low === wantName) {
          return nodes[i];
        }
      }
      for (let i = nodes.length - 1; i >= 0; i--) {
        const txt = String(nodes[i].textContent || '').trim();
        if (!txt || txt.length > 260) continue;
        if (normPath(txt).includes(wantName)) {
          return nodes[i];
        }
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
    ft.setAttribute('data-ptmod-theme', detectThemeMode());
    ft.textContent = msg;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { ft.remove(); }, 3500);
  }

  function scrollToItem(item) {
    const target = findDomTarget(item);
    if (!target) {
      showToast(tr('jumpMissing'));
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
      showToast(tr('revealFail'));
    }
  }

  async function copyText(txt, okMsg) {
    try {
      await navigator.clipboard.writeText(String(txt || ''));
      showToast(okMsg || tr('copiedText'));
    } catch {
      showToast(tr('copyFail'));
    }
  }

  async function fetchImages(forceRender = false, forceFresh = false) {
    const cid = getCid();
    const cidChanged = cid !== state.cid;
    state.cid = cid;
    if (cidChanged) {
      state.search = '';
      state.filter = 'all';
      state.sourceFilter = 'all';
      state.extFilter = 'all';
      state.folderFilter = 'all';
      state.timeFilter = 'all';
      state.sizeFilter = 'all';
      state.previewOnly = false;
      closeLightbox();
      closePreview();
      closeMedia();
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
      const resp = await fetch(state.apiBase + '/api/resources?cid=' + encodeURIComponent(cid) + (forceFresh ? '&fresh=1' : '') + '&token=' + encodeURIComponent(state.token));
      const data = await resp.json();
      const diskItems = Array.isArray(data?.items) ? data.items.map(it => {
        const fileParam = it.relPath ? ('&rel=' + encodeURIComponent(it.relPath)) : ('&id=' + encodeURIComponent(it.id));
        return {
          ...it,
          url: (it.kind === 'image' || it.kind === 'media')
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
        const guessName = cleanUrl.split('/').pop() || ('img-' + (++extraIdx));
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
        name: d.alt || ('Image ' + (idx + 1)),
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
      const nextSig = cid + '::' + nextItems.map(x => x.id + ':' + x.mtimeMs + ':' + (x.sortTimeMs || 0) + ':' + x.size).join('|');
      const changed = nextSig !== state.itemsSig || cidChanged;
      state.items = nextItems;
      state.itemsSig = nextSig;
      updateBadge();
      if (state.drawerOpen && (changed || forceRender || !document.getElementById(DRAWER_ID))) {
        renderDrawer();
      }
    }
  }

  function filterItems(skipKey = '') {
    return filterItemsList(state.items, state, skipKey, tr('convRoot'));
  }

  function filteredItems() {
    return sortItemsList(filterItems(''), state.sortMode);
  }

  function resetAllFilters() {
    state.search = '';
    state.filter = 'all';
    state.sourceFilter = 'all';
    state.extFilter = 'all';
    state.folderFilter = 'all';
    state.timeFilter = 'all';
    state.sizeFilter = 'all';
    state.previewOnly = false;
    const inp = document.getElementById(DRAWER_ID)?.querySelector('.ptmod-ci-search');
    if (inp) inp.value = '';
    const stats = updateFilterChrome();
    renderBodyOnly(stats?.shown);
  }

  function flipSortDirection() {
    state.sortMode = flipSortMode(state.sortMode);
    try { localStorage.setItem(SORT_MODE_KEY, state.sortMode); } catch {}
    const stats = updateFilterChrome();
    renderBodyOnly(stats?.shown);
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

  function closeMedia() {
    state.mediaItem = null;
    const md = document.getElementById(MEDIA_ID);
    if (md) {
      md.querySelectorAll('video,audio').forEach(el => { try { el.pause(); el.removeAttribute('src'); el.load(); } catch {} });
      md.remove();
    }
  }

  function openMediaModal(item) {
    if (!item || !item.url) return;
    closeLightbox();
    closePreview();
    state.mediaItem = item;
    let md = document.getElementById(MEDIA_ID);
    if (!md) {
      md = document.createElement('div');
      md.id = MEDIA_ID;
      md.className = 'ptmod-ci-lb';
      md.setAttribute('data-agy-ext-root', EXT_ID);
      document.body.appendChild(md);
    }
    md.replaceChildren();
    const stage = document.createElement('div');
    stage.className = 'ptmod-ci-lb-stage';
    stage.addEventListener('click', e => { if (e.target === stage) closeMedia(); });
    const player = document.createElement(item.mediaType === 'video' ? 'video' : 'audio');
    player.className = 'ptmod-ci-media-player';
    player.controls = true;
    player.preload = 'metadata';
    player.autoplay = true;
    player.src = item.url;
    player.addEventListener('click', e => e.stopPropagation());
    stage.appendChild(player);
    md.appendChild(stage);
    const bar = document.createElement('div');
    bar.className = 'ptmod-ci-lb-bar';
    const lbl = document.createElement('span');
    lbl.textContent = item.name + (item.size ? ' (' + fmtSize(item.size) + ')' : '');
    bar.appendChild(lbl);
    const speedSel = document.createElement('select');
    speedSel.className = 'ptmod-ci-lb-speed';
    speedSel.title = tr('mediaSpeedTip');
    populateStaticSelect(speedSel, [['0.75', '0.75x'], ['1', '1x'], ['1.25', '1.25x'], ['1.5', '1.5x'], ['2', '2x']], '1');
    speedSel.addEventListener('click', e => e.stopPropagation());
    speedSel.addEventListener('change', () => { player.playbackRate = Number(speedSel.value) || 1; });
    bar.appendChild(speedSel);
    const mkBtn = (txt, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ptmod-ci-lb-btn';
      b.textContent = txt;
      b.addEventListener('click', e => { e.stopPropagation(); fn(); });
      return b;
    };
    bar.appendChild(mkBtn(tr('lbJump'), () => { closeMedia(); scrollToItem(item); }));
    if (item.displayPath) bar.appendChild(mkBtn(tr('pvCopyPath'), () => { void copyText(item.displayPath, tr('copiedPath')); }));
    if (item.relPath || item.displayPath) bar.appendChild(mkBtn(tr('lbFolder'), () => { void revealItem(item); }));
    bar.appendChild(mkBtn(tr('lbClose'), closeMedia));
    md.appendChild(bar);
  }

  function renderPreviewText(scrollEl, statEl, rawText, query) {
    scrollEl.replaceChildren();
    const q = String(query || '').trim().toLowerCase();
    const lines = rawText.split(/\\r?\\n/);
    if (lines.length > 1500) {
      const pre = document.createElement('pre');
      pre.className = 'ptmod-ci-pv-pre';
      if (!q) {
        pre.textContent = rawText;
        statEl.textContent = lines.length + ' lines';
      } else {
        const matched = lines.filter(l => l.toLowerCase().includes(q));
        pre.textContent = matched.length ? matched.join('\\n') : tr('pvNoMatch');
        statEl.textContent = tr('pvMatches', { n: matched.length });
      }
      scrollEl.appendChild(pre);
      return;
    }

    let matchCount = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (q && !line.toLowerCase().includes(q)) continue;
      const row = document.createElement('div');
      row.className = 'ptmod-ci-pv-line';
      const ln = document.createElement('span');
      ln.className = 'ptmod-ci-pv-ln';
      ln.textContent = String(i + 1);
      const lt = document.createElement('span');
      lt.className = 'ptmod-ci-pv-lt';
      matchCount += appendHighlightedText(lt, line || ' ', q, 'ptmod-ci-mark');
      row.appendChild(ln);
      row.appendChild(lt);
      scrollEl.appendChild(row);
    }
    if (q && matchCount === 0) {
      const emp = document.createElement('pre');
      emp.className = 'ptmod-ci-pv-pre';
      emp.textContent = tr('pvNoMatch');
      scrollEl.appendChild(emp);
    }
    statEl.textContent = q ? tr('pvMatches', { n: matchCount }) : (lines.length + ' lines');
  }

  async function openCodePreview(item) {
    if (!item.previewable || !state.cid) return;
    closeLightbox();
    closeMedia();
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
    pv.setAttribute('data-ptmod-theme', detectThemeMode());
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

    let fullText = tr('pvLoading');
    let pvTail = false;
    const bar = document.createElement('div');
    bar.className = 'ptmod-ci-pv-bar';
    const filterInp = document.createElement('input');
    filterInp.type = 'search';
    filterInp.className = 'ptmod-ci-pv-filter';
    filterInp.placeholder = tr('pvFilterPh');
    const statEl = document.createElement('span');
    statEl.className = 'ptmod-ci-pv-stat';
    bar.appendChild(filterInp);
    bar.appendChild(statEl);

    const scrollEl = document.createElement('div');
    scrollEl.className = 'ptmod-ci-pv-scroll';
    const initPre = document.createElement('pre');
    initPre.className = 'ptmod-ci-pv-pre';
    initPre.textContent = fullText;
    scrollEl.appendChild(initPre);

    const tailBtn = mkBtn(tr('pvViewTail'), () => { void loadPreview(!pvTail); });
    tailBtn.style.display = 'none';
    btns.appendChild(tailBtn);
    btns.appendChild(mkBtn(tr('pvCopyBody'), () => { void copyText(fullText, tr('copiedText')); }));
    if (item.displayPath) btns.appendChild(mkBtn(tr('pvCopyPath'), () => { void copyText(item.displayPath, tr('copiedPath')); }));
    btns.appendChild(mkBtn(tr('lbFolder'), () => { void revealItem(item); }));
    btns.appendChild(mkBtn(tr('lbClose'), closePreview));
    hdr.appendChild(btns);

    box.appendChild(hdr);
    box.appendChild(bar);
    box.appendChild(scrollEl);
    pv.appendChild(box);

    filterInp.addEventListener('input', () => {
      renderPreviewText(scrollEl, statEl, fullText, filterInp.value);
    });

    const loadPreview = async wantTail => {
      pvTail = Boolean(wantTail);
      fullText = tr('pvLoading');
      initPre.textContent = fullText;
      scrollEl.replaceChildren(initPre);
      try {
        const r = await fetch(state.apiBase + '/api/preview?cid=' + encodeURIComponent(state.cid) + '&id=' + encodeURIComponent(item.id) + (pvTail ? '&tail=1' : '') + '&token=' + encodeURIComponent(state.token));
        const data = await r.json();
        if (data.ok) {
          pvTail = Boolean(data.tail);
          tailBtn.style.display = data.truncated ? '' : 'none';
          tailBtn.textContent = pvTail ? tr('pvViewHead') : tr('pvViewTail');
          fullText = data.text + (data.truncated ? (pvTail ? tr('pvTruncatedTail') : tr('pvTruncated')) : '');
          renderPreviewText(scrollEl, statEl, fullText, filterInp.value);
        } else {
          tailBtn.style.display = 'none';
          fullText = data.binary ? tr('pvBinary') : (data.error || tr('pvReadFail'));
          initPre.textContent = fullText;
          scrollEl.replaceChildren(initPre);
        }
      } catch {
        tailBtn.style.display = 'none';
        fullText = tr('pvLoadFail');
        initPre.textContent = fullText;
        scrollEl.replaceChildren(initPre);
      }
    };
    await loadPreview(false);
  }

  function openLightbox(item) {
    const imgList = filteredItems().filter(x => x.kind === 'image');
    const idx = imgList.findIndex(x => x.id === item.id);
    if (!imgList.length || idx < 0) return;
    closePreview();
    closeMedia();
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
    img.addEventListener('error', () => {
      const err = document.createElement('div');
      err.className = 'ptmod-ci-lb-err';
      err.textContent = tr('imgLoadFail') + ': ' + item.name;
      stage.replaceChildren(err);
    });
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

    bar.appendChild(mkBtn(tr('lbPrev'), () => { state.lightboxIdx = (state.lightboxIdx - 1 + list.length) % list.length; renderLightbox(list); }));
    bar.appendChild(mkBtn(tr('lbNext'), () => { state.lightboxIdx = (state.lightboxIdx + 1) % list.length; renderLightbox(list); }));
    bar.appendChild(mkBtn(tr('lbJump'), () => { closeLightbox(); scrollToItem(item); }));
    if (item.relPath || item.displayPath) bar.appendChild(mkBtn(tr('lbFolder'), () => { void revealItem(item); }));
    bar.appendChild(mkBtn(tr('lbClose'), closeLightbox));
    lb.appendChild(bar);
  }

  function sourceLabel(src) {
    if (src === 'upload') return tr('srcUpload');
    if (src === 'artifact') return tr('srcArtifact');
    if (src === 'scratch') return tr('srcScratch');
    if (src === 'ref') return tr('srcRef');
    return tr('srcDom');
  }

  function renderBodyOnly(preFiltered = null) {
    const drawer = document.getElementById(DRAWER_ID);
    if (!drawer) return;
    const body = drawer.querySelector('.ptmod-ci-body');
    if (!body) return;
    const prevScrollTop = body.scrollTop || 0;
    body.replaceChildren();

    const list = preFiltered ? sortItemsList(preFiltered, state.sortMode) : filteredItems();
    if (!state.cid) {
      const emp = document.createElement('div');
      emp.className = 'ptmod-ci-empty';
      emp.textContent = tr('noCid');
      body.appendChild(emp);
      return;
    }
    if (list.length === 0) {
      const emp = document.createElement('div');
      emp.className = 'ptmod-ci-empty';
      const hasF = activeFilterCount(state, true, true) > 0 && state.items.length > 0;
      emp.textContent = state.loading ? tr('loading') : (hasF ? tr('emptyFiltered') : tr('empty'));
      if (!state.loading && hasF) {
        const br = document.createElement('br');
        const rb = document.createElement('button');
        rb.type = 'button';
        rb.className = 'ptmod-ci-empty-btn';
        rb.textContent = tr('resetAllBtn');
        rb.addEventListener('click', resetAllFilters);
        emp.appendChild(br);
        emp.appendChild(rb);
      }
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
        img.addEventListener('error', () => {
          const fb = document.createElement('div');
          fb.className = 'ptmod-ci-img-err';
          const ex = document.createElement('span');
          ex.className = 'ptmod-ci-ext other';
          ex.textContent = item.ext || 'IMG';
          const tx = document.createElement('span');
          tx.textContent = tr('imgLoadFail');
          fb.appendChild(ex);
          fb.appendChild(tx);
          img.replaceWith(fb);
        });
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
          if (item.kind === 'media') openMediaModal(item);
          else if (item.previewable) void openCodePreview(item);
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
        fld.textContent = curFolderLabel(item.folderHint || '');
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
      tSpan.textContent = fmtTime(item.sortTimeMs || item.mtimeMs, true) || '-';
      const sSpan = document.createElement('span');
      sSpan.textContent = fmtSize(item.size) || '';
      info.appendChild(tSpan);
      info.appendChild(sSpan);
      meta.appendChild(nm);
      meta.appendChild(info);
      card.appendChild(meta);

      const btns = document.createElement('div');
      btns.className = 'ptmod-ci-card-btns';

      const mkAct = (label, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ptmod-ci-act';
        b.textContent = label;
        b.title = title;
        b.addEventListener('click', fn);
        return b;
      };

      btns.appendChild(mkAct(tr('actJump'), tr('actJumpTip'), () => { scrollToItem(item); }));
      if (item.kind === 'media') {
        btns.appendChild(mkAct(tr('actPlay'), tr('actPlayTip'), () => { openMediaModal(item); }));
      }
      if (item.previewable) {
        btns.appendChild(mkAct(tr('actView'), tr('actViewTip'), () => { void openCodePreview(item); }));
      }
      if (item.displayPath || item.relPath) {
        btns.appendChild(mkAct(tr('actPath'), item.displayPath || tr('actPathTip'), () => {
          void copyText(item.displayPath || item.relPath || item.name, tr('copiedPath'));
        }));
        btns.appendChild(mkAct(tr('actFolder'), item.displayPath || tr('actFolderTip'), () => {
          void revealItem(item);
        }));
      }

      card.appendChild(btns);
      body.appendChild(card);
    }

    if (prevScrollTop > 0) body.scrollTop = prevScrollTop;
  }

  function populateSourceSelect(sel, counts) {
    const prev = state.sourceFilter || 'all';
    sel.replaceChildren();
    const opts = [
      ['all', tr('srcAll')],
      ['upload', tr('srcUpload') + ' (' + (counts.get('upload') || 0) + ')'],
      ['artifact', tr('srcArtifact') + ' (' + (counts.get('artifact') || 0) + ')'],
      ['scratch', tr('srcScratch') + ' (' + (counts.get('scratch') || 0) + ')'],
      ['ref', tr('srcRef') + ' (' + (counts.get('ref') || 0) + ')']
    ];
    if (state.items.some(x => x.source === 'dom') || prev === 'dom') {
      opts.push(['dom', tr('srcDom') + ' (' + (counts.get('dom') || 0) + ')']);
    }
    for (const [val, text] of opts) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = text;
      sel.appendChild(o);
    }
    sel.value = prev;
  }

  function updateFilterChrome() {
    const drawer = document.getElementById(DRAWER_ID);
    if (!drawer) return null;
    drawer.setAttribute('data-ptmod-theme', detectThemeMode());

    const hasMediaAny = state.items.some(x => x.kind === 'media');
    const hasOtherAny = state.items.some(x => x.kind === 'other');
    if (state.filter === 'media' && !hasMediaAny) state.filter = 'all';
    if (state.filter === 'other' && !hasOtherAny) state.filter = 'all';

    const stats = computeFacetStats(state.items, state, tr('convRoot'));
    const shownCount = stats.shown.length;
    const totalCount = state.items.length;
    const totalActive = activeFilterCount(state, true, true);
    const panelActive = activeFilterCount(state, false, false);

    const titleTxt = drawer.querySelector('.ptmod-ci-title-txt');
    if (titleTxt) titleTxt.textContent = tr('drawerTitle');
    const sub = drawer.querySelector('.ptmod-ci-sub');
    if (sub) sub.textContent = totalActive > 0 ? '(' + shownCount + '/' + totalCount + ')' : '(' + totalCount + ')';
    const langBtn = drawer.querySelector('.ptmod-ci-langbtn');
    if (langBtn) langBtn.textContent = tr('langSwitch');
    const sortBtn = drawer.querySelector('.ptmod-ci-sortbtn');
    if (sortBtn) {
      sortBtn.textContent = sortLabel(state.sortMode, tr);
      sortBtn.title = tr('sortTip');
    }
    const refBtn = drawer.querySelector('.ptmod-ci-refbtn');
    if (refBtn) refBtn.textContent = tr('refresh');
    const closeBtn = drawer.querySelector('.ptmod-ci-closebtn');
    if (closeBtn) closeBtn.textContent = tr('close');
    const inp = drawer.querySelector('.ptmod-ci-search');
    if (inp) inp.placeholder = tr('searchPh');

    const fToggle = drawer.querySelector('.ptmod-ci-ftoggle');
    if (fToggle) {
      fToggle.textContent = (state.filtersOpen ? tr('filterCollapse') : tr('filterBtn')) + (panelActive > 0 ? ' (' + panelActive + ')' : '');
      fToggle.title = tr('filterTip');
      fToggle.setAttribute('data-open', state.filtersOpen ? '1' : '0');
      fToggle.setAttribute('data-active', panelActive > 0 ? '1' : '0');
      fToggle.setAttribute('aria-expanded', state.filtersOpen ? 'true' : 'false');
    }
    const resetBtn = drawer.querySelector('.ptmod-ci-resetbtn');
    if (resetBtn) {
      resetBtn.textContent = tr('resetFilters');
      resetBtn.style.display = totalActive > 0 ? '' : 'none';
    }

    const sw = drawer.querySelector('.ptmod-ci-search-wrap');
    if (sw) sw.classList.toggle('ptmod-ci-drawer-sep', !state.filtersOpen && totalActive === 0);

    const filtersBox = drawer.querySelector('.ptmod-ci-filters');
    if (filtersBox) filtersBox.style.display = state.filtersOpen ? 'flex' : 'none';

    const srcSel = drawer.querySelector('.ptmod-ci-srcsel');
    if (srcSel) populateSourceSelect(srcSel, stats.sourceCounts);
    const extSel = drawer.querySelector('.ptmod-ci-extsel');
    if (extSel) populateFacetCounts(extSel, tr('extAll'), stats.extCounts, v => v, state.extFilter);
    const folderSel = drawer.querySelector('.ptmod-ci-foldersel');
    if (folderSel) populateFacetCounts(folderSel, tr('folderAll'), stats.folderCounts, curFolderLabel, state.folderFilter);
    const timeSel = drawer.querySelector('.ptmod-ci-timesel');
    if (timeSel) {
      populateStaticSelect(timeSel, [
        ['all', tr('timeAll')],
        ['today', tr('timeToday')],
        ['24h', tr('time24h')],
        ['7d', tr('time7d')],
        ['30d', tr('time30d')]
      ], state.timeFilter);
    }
    const sizeSel = drawer.querySelector('.ptmod-ci-sizesel');
    if (sizeSel) {
      populateStaticSelect(sizeSel, [
        ['all', tr('sizeAll')],
        ['lt10k', tr('sizeLt10k')],
        ['10k_1m', tr('size10k1m')],
        ['1m_10m', tr('size1m10m')],
        ['gt10m', tr('sizeGt10m')]
      ], state.sizeFilter);
    }
    const sortSel = drawer.querySelector('.ptmod-ci-sortsel');
    if (sortSel) {
      populateStaticSelect(sortSel, [
        ['time_desc', tr('sortTimeDesc')],
        ['time_asc', tr('sortTimeAsc')],
        ['name_asc', tr('sortNameAsc')],
        ['name_desc', tr('sortNameDesc')],
        ['size_desc', tr('sortSizeDesc')],
        ['size_asc', tr('sortSizeAsc')]
      ], state.sortMode);
    }

    const pvBtn = drawer.querySelector('.ptmod-ci-pvtoggle');
    if (pvBtn) {
      pvBtn.textContent = tr('previewOnly') + ' (' + stats.pvCount + ')';
      pvBtn.setAttribute('data-active', state.previewOnly ? '1' : '0');
    }
    const copyAllBtn = drawer.querySelector('.ptmod-ci-copyall');
    if (copyAllBtn) {
      copyAllBtn.textContent = tr('copyAllPaths');
      copyAllBtn.title = tr('copyAllPathsTip');
      copyAllBtn.style.display = shownCount > 0 ? '' : 'none';
    }
    const fStat = drawer.querySelector('.ptmod-ci-fstat');
    if (fStat) {
      fStat.textContent = totalActive > 0
        ? tr('statFiltered', { shown: shownCount, total: totalCount })
        : tr('statTotal', { total: totalCount });
    }

    const tabs = drawer.querySelector('.ptmod-ci-tabs');
    if (tabs) {
      tabs.replaceChildren();
      const counts = stats.kindCounts;
      const tabDefs = [
        ['all', tr('tabAll') + ' (' + counts.all + ')'],
        ['image', tr('tabImage') + ' (' + counts.image + ')'],
        ['package', tr('tabPackage') + ' (' + counts.package + ')'],
        ['code', tr('tabCode') + ' (' + counts.code + ')'],
        ['doc', tr('tabDoc') + ' (' + counts.doc + ')']
      ];
      if (hasMediaAny || counts.media > 0) tabDefs.splice(2, 0, ['media', tr('tabMedia') + ' (' + counts.media + ')']);
      if (hasOtherAny || counts.other > 0) tabDefs.push(['other', tr('tabOther') + ' (' + counts.other + ')']);
      for (const [key, label] of tabDefs) {
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.className = 'ptmod-ci-tab';
        tb.setAttribute('data-active', state.filter === key ? '1' : '0');
        tb.textContent = label;
        tb.addEventListener('click', () => { state.filter = key; const next = updateFilterChrome(); renderBodyOnly(next?.shown); });
        tabs.appendChild(tb);
      }
    }

    const chipsEl = drawer.querySelector('.ptmod-ci-chips');
    if (chipsEl) {
      chipsEl.replaceChildren();
      const chips = [];
      if (state.filter !== 'all') chips.push([tr('chipKind') + ': ' + kindLabel(state.filter, tr), () => { state.filter = 'all'; }]);
      if (state.sourceFilter !== 'all') chips.push([tr('chipSrc') + ': ' + sourceLabel(state.sourceFilter), () => { state.sourceFilter = 'all'; }]);
      if (state.extFilter !== 'all') chips.push([tr('chipExt') + ': ' + state.extFilter, () => { state.extFilter = 'all'; }]);
      if (state.folderFilter !== 'all') chips.push([tr('chipFolder') + ': ' + curFolderLabel(state.folderFilter), () => { state.folderFilter = 'all'; }]);
      if (state.timeFilter !== 'all') chips.push([tr('chipTime') + ': ' + timeLabel(state.timeFilter, tr), () => { state.timeFilter = 'all'; }]);
      if (state.sizeFilter !== 'all') chips.push([tr('chipSize') + ': ' + sizeLabel(state.sizeFilter, tr), () => { state.sizeFilter = 'all'; }]);
      if (state.previewOnly) chips.push([tr('previewOnly'), () => { state.previewOnly = false; }]);
      if (state.search.trim()) chips.push([tr('chipSearch') + ': ' + state.search.trim(), () => {
        state.search = '';
        if (inp) inp.value = '';
      }]);
      chipsEl.style.display = chips.length ? 'flex' : 'none';
      for (const [label, clearFn] of chips) {
        const ch = document.createElement('button');
        ch.type = 'button';
        ch.className = 'ptmod-ci-chip';
        ch.title = tr('chipRemoveTip');
        ch.textContent = label + ' ×';
        ch.addEventListener('click', () => { clearFn(); const next = updateFilterChrome(); renderBodyOnly(next?.shown); });
        chipsEl.appendChild(ch);
      }
    }
    return stats;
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
      titleText.className = 'ptmod-ci-title-txt';
      const sub = document.createElement('span');
      sub.className = 'ptmod-ci-sub';
      title.appendChild(titleText);
      title.appendChild(sub);
      hdr.appendChild(title);

      const acts = document.createElement('div');
      acts.className = 'ptmod-ci-actions';
      const langBtn = document.createElement('button');
      langBtn.type = 'button';
      langBtn.className = 'ptmod-ci-iconbtn ptmod-ci-langbtn';
      langBtn.addEventListener('click', () => {
        state.lang = state.lang === 'zh' ? 'en' : 'zh';
        try { localStorage.setItem(LANG_STORAGE_KEY, state.lang); } catch {}
        const next = updateFilterChrome();
        renderBodyOnly(next?.shown);
        updateButtonState();
      });
      const sortBtn = document.createElement('button');
      sortBtn.type = 'button';
      sortBtn.className = 'ptmod-ci-iconbtn ptmod-ci-sortbtn';
      sortBtn.addEventListener('click', flipSortDirection);
      const refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'ptmod-ci-iconbtn ptmod-ci-refbtn';
      refBtn.addEventListener('click', () => { void fetchImages(true, true); });
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ptmod-ci-iconbtn ptmod-ci-closebtn';
      closeBtn.addEventListener('click', () => { state.drawerOpen = false; renderDrawer(); });
      acts.appendChild(langBtn);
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
      inp.value = state.search;
      inp.addEventListener('input', () => {
        state.search = inp.value;
        const next = updateFilterChrome();
        renderBodyOnly(next?.shown);
      });
      const fToggle = document.createElement('button');
      fToggle.type = 'button';
      fToggle.className = 'ptmod-ci-ftoggle';
      fToggle.addEventListener('click', () => {
        state.filtersOpen = !state.filtersOpen;
        try { localStorage.setItem(FILTERS_OPEN_KEY, state.filtersOpen ? '1' : '0'); } catch {}
        updateFilterChrome();
      });
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'ptmod-ci-resetbtn';
      resetBtn.addEventListener('click', resetAllFilters);
      sw.appendChild(inp);
      sw.appendChild(fToggle);
      sw.appendChild(resetBtn);
      drawer.appendChild(sw);

      const filtersBox = document.createElement('div');
      filtersBox.className = 'ptmod-ci-filters';
      const fGrid = document.createElement('div');
      fGrid.className = 'ptmod-ci-filters-grid';
      const mkSel = (cls, onChange) => {
        const s = document.createElement('select');
        s.className = cls;
        s.addEventListener('change', () => { onChange(s.value); const next = updateFilterChrome(); renderBodyOnly(next?.shown); });
        return s;
      };
      fGrid.appendChild(mkSel('ptmod-ci-srcsel', v => { state.sourceFilter = v; }));
      fGrid.appendChild(mkSel('ptmod-ci-fsel ptmod-ci-extsel', v => { state.extFilter = v; }));
      fGrid.appendChild(mkSel('ptmod-ci-fsel ptmod-ci-foldersel', v => { state.folderFilter = v; }));
      fGrid.appendChild(mkSel('ptmod-ci-fsel ptmod-ci-timesel', v => { state.timeFilter = v; }));
      fGrid.appendChild(mkSel('ptmod-ci-fsel ptmod-ci-sizesel', v => { state.sizeFilter = v; }));
      fGrid.appendChild(mkSel('ptmod-ci-fsel ptmod-ci-sortsel', v => {
        state.sortMode = v;
        try { localStorage.setItem(SORT_MODE_KEY, state.sortMode); } catch {}
      }));
      const fFoot = document.createElement('div');
      fFoot.className = 'ptmod-ci-filters-foot';
      const pvBtn = document.createElement('button');
      pvBtn.type = 'button';
      pvBtn.className = 'ptmod-ci-pvtoggle';
      pvBtn.addEventListener('click', () => { state.previewOnly = !state.previewOnly; const next = updateFilterChrome(); renderBodyOnly(next?.shown); });
      const fStatWrap = document.createElement('div');
      fStatWrap.className = 'ptmod-ci-fstat-wrap';
      const copyAllBtn = document.createElement('button');
      copyAllBtn.type = 'button';
      copyAllBtn.className = 'ptmod-ci-copyall';
      copyAllBtn.style.display = 'none';
      copyAllBtn.addEventListener('click', () => {
        const txt = formatPathsText(filteredItems());
        if (!txt) return;
        const n = txt.split('\\n').length;
        void copyText(txt, tr('copiedAllPaths', { n }));
      });
      const fStat = document.createElement('span');
      fStat.className = 'ptmod-ci-fstat';
      fStatWrap.appendChild(copyAllBtn);
      fStatWrap.appendChild(fStat);
      fFoot.appendChild(pvBtn);
      fFoot.appendChild(fStatWrap);
      filtersBox.appendChild(fGrid);
      filtersBox.appendChild(fFoot);
      drawer.appendChild(filtersBox);

      const chipsEl = document.createElement('div');
      chipsEl.className = 'ptmod-ci-chips';
      drawer.appendChild(chipsEl);

      const body = document.createElement('div');
      body.className = 'ptmod-ci-body';
      drawer.appendChild(body);
      document.body.appendChild(drawer);
    }

    const stats = updateFilterChrome();
    renderBodyOnly(stats?.shown);
    updateButtonState();
  }

  function updateButtonState() {
    const btn = document.getElementById(BTN_ID);
    if (!btn) return;
    btn.setAttribute('data-open', state.drawerOpen ? '1' : '0');
    btn.setAttribute('aria-label', tr('btnTip'));
    btn.setAttribute('title', tr('btnTip'));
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
      if (state.mediaItem) { closeMedia(); return; }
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
    if (state.drawerOpen && !state.mediaItem && !state.previewItem && state.lightboxIdx < 0 && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableTarget(e.target)) {
      const inp = document.getElementById(DRAWER_ID)?.querySelector('.ptmod-ci-search');
      if (inp) {
        e.preventDefault();
        inp.focus();
        return;
      }
    }
    if (state.lightboxIdx >= 0 && !isEditableTarget(e.target)) {
      const imgList = filteredItems().filter(x => x.kind === 'image');
      if (e.key === 'ArrowLeft' && imgList.length) {
        state.lightboxIdx = (state.lightboxIdx - 1 + imgList.length) % imgList.length;
        renderLightbox(imgList);
      }
      if (e.key === 'ArrowRight' && imgList.length) {
        state.lightboxIdx = (state.lightboxIdx + 1) % imgList.length;
        renderLightbox(imgList);
      }
      return;
    }
    if (state.mediaItem && !isEditableTarget(e.target)) {
      const mediaEl = document.querySelector('#' + MEDIA_ID + ' video, #' + MEDIA_ID + ' audio');
      if (mediaEl) {
        if (e.key === ' ') {
          e.preventDefault();
          if (mediaEl.paused) void mediaEl.play(); else mediaEl.pause();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          mediaEl.currentTime = Math.max(0, (mediaEl.currentTime || 0) - 5);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          const cap = Number.isFinite(mediaEl.duration) ? mediaEl.duration : Infinity;
          mediaEl.currentTime = Math.min(cap, (mediaEl.currentTime || 0) + 5);
        }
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
    closeMedia();
    document.getElementById(BTN_ID)?.remove();
    document.getElementById(DRAWER_ID)?.remove();
    document.getElementById(LIGHTBOX_ID)?.remove();
    document.getElementById(PREVIEW_ID)?.remove();
    document.getElementById(MEDIA_ID)?.remove();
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

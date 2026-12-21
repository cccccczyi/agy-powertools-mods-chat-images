import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createComposer } from './composer.mjs';
import { createWallDrag } from './wall-drag.mjs';
import { createWallIcons } from './wall-icons.mjs';
import { createPaneController } from './pane-controller.mjs';
import { createWallView } from './wall-view.mjs';

export const wallStyles = readFileSync(new URL('./wall.css', import.meta.url), 'utf8');
// Only pair a pane and chat belonging to this plugin process. A channel name
// conveys no file access. The local API separately checks a one-use ticket.
const dragChannel = 'ptmod-ci-drag-' + randomBytes(16).toString('hex');

export function buildInjectScript({ apiBase, token, version = '1.2.3', pane = false }) {
  const cfg = JSON.stringify({ apiBase, token, version, pane });
  return `(() => {
  const CFG = ${cfg};
  const boot = CFG.pane ? document.getElementById('ptmod-ci-boot') : null;
  if (boot) CFG.token = boot.dataset.key;
  const EXT_ID = 'agy-powertools-mods-chat-images';
  const STATE_KEY = '__ptmodChatImagesState';
  const PREF_KEYS = {
    lang: 'ptmod-ci-lang',
    filtersOpen: 'ptmod-ci-filters-open',
    view: 'ptmod-ci-view',
    density: 'ptmod-ci-density'
  };
  const prev = window[STATE_KEY];
  if (prev && prev.apiBase === CFG.apiBase && prev.token === CFG.token && prev.version === CFG.version && prev.active) {
    if (typeof prev.ensureMounted === 'function') prev.ensureMounted();
    return { status: 'already-mounted', cid: prev.cid || '' };
  }
  if (prev && typeof prev.cleanup === 'function') {
    try { prev.cleanup(); } catch {}
  }

  function preference(field, choices, fallback) {
    try {
      const value = localStorage.getItem(PREF_KEYS[field]);
      if (choices.includes(value)) return value;
    } catch {}
    return fallback;
  }

  const I18N = {
    zh: {
      drawerTitle: '当前会话文件墙',
      paneTitle: '会话文件墙',
      selectConversation: '选择会话',
      currentConversation: '当前会话',
      dragTip: '拖到会话正文或输入框引用文件',
      dropHint: '松开以引用文件',
      dropCopyHint: '松开复制路径',
      dropInvalid: '此处无法引用，请拖到当前会话的输入框。',
      dropMention: '已引用 {name}',
      dropPath: '已在输入框插入文件路径',
      dropCopied: '已复制文件路径，请粘贴到输入框',
      dropMissing: '文件已变更或拖动已过期，请刷新后重试。',
      dropFailed: '引用失败，请使用文件旁的复制路径按钮。',
      dropNoHost: '未连接到会话窗口，请用 Alt+I 打开浮窗拖动。',
      fileCount: '{n} 个文件',
      loadingConversations: '正在读取会话…',
      noConversations: '尚未找到包含文件的会话。',
      conversationsFailed: '会话列表加载失败，请刷新重试。',
      resourcesFailed: '文件加载失败，请刷新重试。',
      sessionExpired: '侧栏连接已失效，请重新加载。',
      reloadPane: '重新加载',
      retry: '重试',
      jumpFailed: '无法定位消息，请确认该会话已打开。',
      btnTip: '当前会话文件墙 (Alt+I)',
      sortTimeDesc: '最新在前',
      sortTimeAsc: '最早在前',
      sortNameAsc: '名称 A-Z',
      sortNameDesc: '名称 Z-A',
      sortSizeDesc: '体积大-小',
      sortSizeAsc: '体积小-大',
      sortTip: '排序方式',
      views: '视图',
      grid: '方框',
      list: '列表',
      density: '显示密度',
      compact: '紧凑',
      standard: '标准',
      column_name: '文件名',
      column_source: '来源',
      column_time: '时间',
      column_size: '大小',
      column_actions: '操作',
      more: '更多操作',
      refresh: '刷新',
      close: '关闭',
      searchPh: '搜索名称、路径或扩展名',
      searchTip: '搜索名称、路径或扩展名，支持空格与 -排除',
      filterBtn: '筛选',
      filterCollapse: '收起',
      filterTip: '展开或收起多维筛选条件',
      resetFilters: '重置',
      resetAllBtn: '重置筛选',
      srcAll: '全部来源',
      srcUpload: '上传',
      srcArtifact: '产物',
      srcScratch: '临时',
      srcRef: '引用',
      srcDom: '页面',
      extAll: '全部格式',
      folderAll: '全部目录',
      convRoot: '会话根目录',
      timeAll: '全部时间',
      timeToday: '今天',
      time24h: '近 24 小时',
      time7d: '近 7 天',
      time30d: '近 30 天',
      sizeAll: '全部大小',
      sizeLt10k: '< 10 KB',
      size10k1m: '10 KB - 1 MB',
      size1m10m: '1 - 10 MB',
      sizeGt10m: '>= 10 MB',
      previewOnly: '仅可预览',
      chipSrc: '来源',
      chipExt: '格式',
      chipFolder: '目录',
      chipTime: '时间',
      chipSize: '大小',
      chipRemoveTip: '移除此筛选',
      tabAll: '全部',
      tabImage: '图片',
      tabMedia: '媒体',
      tabPackage: '安装包',
      tabCode: '代码',
      tabDoc: '文档',
      tabOther: '其他',
      noCid: '当前未进入具体会话页面，打开任意历史会话后即可查看该会话全部资源。',
      loading: '正在加载当前会话文件…',
      empty: '当前会话暂无文件。',
      emptyFiltered: '当前筛选条件下无匹配文件。',
      actJump: '定位',
      actJumpTip: '定位到原消息',
      actView: '查看',
      actPlay: '播放',
      actPath: '路径',
      actPathTip: '复制文件完整路径',
      actFolder: '文件夹',
      actFolderTip: '打开所在文件夹',
      jumpMissing: '该历史项当前未渲染在页面 DOM 中，可直接预览或点「文件夹」。',
      revealFail: '打开文件夹失败，请确认 sidecar 服务运行正常。',
      copiedText: '已复制源码内容',
      copiedPath: '已复制文件路径',
      copyFail: '复制失败',
      lbPrev: '上一张',
      lbNext: '下一张',
      lbJump: '定位消息',
      lbFolder: '打开位置',
      lbClose: '关闭 (Esc)',
      pvLoading: '正在加载文件内容…',
      pvBinary: '检测到二进制内容，无法以纯文本预览，可点击「打开位置」查看原文件。',
      pvReadFail: '读取失败',
      pvLoadFail: '加载失败',
      pvTruncated: '\\n\\n... [仅预览前 256 KB，UTF-8 安全边界截断]',
      pvFilterPh: '在文件内检索关键字…',
      pvMatches: '{n} 处匹配',
      pvNoMatch: '无匹配行',
      pvCopyBody: '复制内容',
      pvCopyPath: '复制路径',
      langSwitch: 'EN'
    },
    en: {
      drawerTitle: 'Chat File Wall',
      paneTitle: 'Chat File Wall',
      selectConversation: 'Select conversation',
      currentConversation: 'Current chat',
      dragTip: 'Drag onto the conversation or message box to reference this file',
      dropHint: 'Release to reference file',
      dropCopyHint: 'Release to copy path',
      dropInvalid: 'Cannot add a reference here. Drop on the current message box.',
      dropMention: 'Referenced {name}',
      dropPath: 'Inserted the file path into the draft',
      dropCopied: 'Path copied. Paste it into the message box.',
      dropMissing: 'The file changed or the drag expired. Refresh and retry.',
      dropFailed: 'Could not reference this file. Use Copy path beside the file.',
      dropNoHost: 'Chat window unavailable. Open the drawer with Alt+I and drag from there.',
      fileCount: '{n} files',
      loadingConversations: 'Loading conversations…',
      noConversations: 'No conversations with files yet.',
      conversationsFailed: 'Could not load conversations.',
      resourcesFailed: 'Could not load files.',
      sessionExpired: 'The pane connection expired. Reload to reconnect.',
      reloadPane: 'Reload',
      retry: 'Retry',
      jumpFailed: 'Cannot locate the message. Check that the conversation is open.',
      btnTip: 'Chat File Wall (Alt+I)',
      sortTimeDesc: 'Newest',
      sortTimeAsc: 'Oldest',
      sortNameAsc: 'Name A-Z',
      sortNameDesc: 'Name Z-A',
      sortSizeDesc: 'Largest',
      sortSizeAsc: 'Smallest',
      sortTip: 'Sort by',
      views: 'View',
      grid: 'Grid',
      list: 'List',
      density: 'Density',
      compact: 'Compact',
      standard: 'Standard',
      column_name: 'Name',
      column_source: 'From',
      column_time: 'Time',
      column_size: 'Size',
      column_actions: 'Actions',
      more: 'File actions',
      refresh: 'Refresh',
      close: 'Close',
      searchPh: 'Search name, path or extension',
      searchTip: 'Search name/path/ext (space=AND, -exclude)',
      filterBtn: 'Filters',
      filterCollapse: 'Hide',
      filterTip: 'Toggle multi-criteria filters',
      resetFilters: 'Reset',
      resetAllBtn: 'Reset filters',
      srcAll: 'All sources',
      srcUpload: 'Upload',
      srcArtifact: 'Artifact',
      srcScratch: 'Scratch',
      srcRef: 'Ref',
      srcDom: 'Page',
      extAll: 'All types',
      folderAll: 'All folders',
      convRoot: 'Conv root',
      timeAll: 'Any time',
      timeToday: 'Today',
      time24h: 'Last 24h',
      time7d: 'Last 7d',
      time30d: 'Last 30d',
      sizeAll: 'Any size',
      sizeLt10k: '< 10 KB',
      size10k1m: '10 KB - 1 MB',
      size1m10m: '1 - 10 MB',
      sizeGt10m: '>= 10 MB',
      previewOnly: 'Previewable',
      chipSrc: 'Source',
      chipExt: 'Ext',
      chipFolder: 'Folder',
      chipTime: 'Time',
      chipSize: 'Size',
      chipRemoveTip: 'Remove filter',
      tabAll: 'All',
      tabImage: 'Images',
      tabMedia: 'Media',
      tabPackage: 'Packages',
      tabCode: 'Code',
      tabDoc: 'Docs',
      tabOther: 'Other',
      noCid: 'Open any conversation to inspect all of its images, installers, code, and docs.',
      loading: 'Scanning conversation resources…',
      empty: 'No files in this conversation yet.',
      emptyFiltered: 'No files match the active filters.',
      actJump: 'Jump',
      actJumpTip: 'Jump to message',
      actView: 'View',
      actPlay: 'Play',
      actPath: 'Path',
      actPathTip: 'Copy full file path',
      actFolder: 'Folder',
      actFolderTip: 'Show in folder',
      jumpMissing: 'This historical item is not currently mounted in the DOM. Preview it or click "Folder".',
      revealFail: 'Failed to open folder; ensure the sidecar service is running.',
      copiedText: 'Source content copied',
      copiedPath: 'File path copied',
      copyFail: 'Copy failed',
      lbPrev: 'Prev',
      lbNext: 'Next',
      lbJump: 'Locate',
      lbFolder: 'Folder',
      lbClose: 'Close (Esc)',
      pvLoading: 'Loading file preview…',
      pvBinary: 'Binary content detected; cannot preview as plain text. Click "Folder" to open locally.',
      pvReadFail: 'Failed to read file',
      pvLoadFail: 'Failed to load preview',
      pvTruncated: '\\n\\n... [Preview capped at first 256 KB]',
      pvFilterPh: 'Filter or find inside file…',
      pvMatches: '{n} match(es)',
      pvNoMatch: 'No matching lines',
      pvCopyBody: 'Copy Text',
      pvCopyPath: 'Copy Path',
      langSwitch: '中'
    }
  };

  const state = {
    active: true,
    apiBase: CFG.apiBase,
    token: CFG.token,
    version: CFG.version,
    lang: preference('lang', ['zh', 'en'], String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en'),
    view: preference('view', ['grid', 'list'], 'grid'),
    density: preference('density', ['compact', 'standard'], 'compact'),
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
    sortMode: 'time_desc',
    filtersOpen: preference('filtersOpen', ['0', '1'], '0') === '1',
    drawerOpen: CFG.pane,
    loadError: false,
    expired: false,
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
    const dict = I18N[state.lang] || I18N.zh;
    let s = dict[key] || I18N.zh[key] || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        s = s.replace('{' + k + '}', String(v));
      }
    }
    return s;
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
    if (pane) return pane.cid;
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
    style.textContent = ${pane ? "''" : JSON.stringify(wallStyles)};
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
    if (pane) {
      const { id, kind, name, relPath, displayPath, source, sourceIndex } = item;
      void request('jump', {}, {
        cid: state.cid, item: { id, kind, name, relPath, displayPath, source, sourceIndex }
      }).catch(() => showToast(tr('jumpFailed')));
      return;
    }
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

  function apiUrl(endpoint, params) {
    const query = new URLSearchParams(params);
    query.set(pane ? 'wallKey' : 'token', state.token);
    return state.apiBase + '/api/' + endpoint + '?' + query;
  }

  async function request(endpoint, params, body) {
    const url = pane && body ? '/api/' + endpoint : apiUrl(endpoint, params);
    const options = body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pane ? { ...body, wallKey: state.token } : body)
    } : { method: 'GET' };
    const bridge = pane && window.sidecar;
    if (pane && typeof AbortSignal?.timeout === 'function') options.signal = AbortSignal.timeout(25000);
    const response = await (typeof bridge?.fetch === 'function'
      ? bridge.fetch(url, options)
      : fetch(url, options));
    if (pane && response?.status === 401) state.expired = true;
    // Some SDK versions decode JSON in the bridge, others return a Response.
    const data = typeof response?.json === 'function' ? await response.json() : response;
    if (pane && data?.error === 'Unauthorized') state.expired = true;
    if ((!data || response.ok === false || data.ok === false) && !(endpoint === 'preview' && data?.binary)) {
      throw new Error(data?.error || 'Request failed');
    }
    return data;
  }

  async function revealItem(item) {
    if (!state.cid || (!item.id && !item.relPath && !item.displayPath)) return;
    try {
      await request('reveal', {}, { cid: state.cid, id: item.id, relPath: item.relPath, displayPath: item.displayPath });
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

  // Only the latest request may change the wall after a conversation switch.
  let loadId = 0;
  async function fetchImages(forceRender = false) {
    const cid = getCid();
    if (!forceRender && state.loading && state.cid === cid) return;
    const id = ++loadId;
    const hadError = state.loadError;
    const cidChanged = cid !== state.cid;
    state.cid = cid;
    if (cidChanged) {
      drag.cancel();
      state.items = [];
      state.itemsSig = '';
      state.loadError = false;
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
      state.loading = false;
      const changed = state.items.length > 0 || cidChanged;
      state.items = [];
      state.itemsSig = '';
      updateBadge();
      if (state.drawerOpen && (changed || forceRender)) renderDrawer();
      return;
    }
    state.loading = true;
    if (cidChanged && state.drawerOpen) renderDrawer();
    let nextItems = [];
    let failed = false;
    try {
      const data = await request('resources', forceRender ? { cid, fresh: 1 } : { cid });
      if (id !== loadId || !state.active) return;
      if (!Array.isArray(data.items) || (data.cid && data.cid !== cid)) throw new Error('Invalid file list');
      const diskItems = data.items.map(it => ({
        ...it,
        url: it.kind === 'image' || it.kind === 'media'
          ? apiUrl('file', it.relPath ? { cid, rel: it.relPath } : { cid, id: it.id })
          : ''
      }));
      const domImgs = pane ? [] : scanDomImages();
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
      failed = true;
      nextItems = state.items;
      if (!pane && !nextItems.length) {
        nextItems = scanDomImages().map((d, idx) => ({
          id: 'dom:' + idx, name: d.alt || ('Image ' + (idx + 1)), ext: 'IMG',
          kind: 'image', relPath: '', source: 'dom', domSrc: d.src, url: d.src, size: 0, mtimeMs: 0
        }));
      }
    }
    if (id !== loadId || !state.active) return;
    state.loading = false;
    state.loadError = failed;
    const nextSig = cid + '::' + nextItems.map(x => x.id + ':' + x.mtimeMs + ':' + (x.sortTimeMs || 0) + ':' + x.size).join('|');
    const changed = nextSig !== state.itemsSig || cidChanged || hadError !== failed;
    state.items = nextItems;
    state.itemsSig = nextSig;
    updateBadge();
    if (state.drawerOpen && (changed || forceRender || !document.getElementById(DRAWER_ID))) {
      renderDrawer();
    }
  }

  function parseSearchQuery(raw) {
    const tokens = String(raw || '').trim().toLowerCase().split(/\\s+/).filter(Boolean);
    const inc = [];
    const exc = [];
    for (const t of tokens) {
      if (t.length > 1 && t.startsWith('-')) {
        const val = t.slice(1);
        exc.push(val.startsWith('*.') && val.length > 2 ? val.slice(1) : val);
      } else {
        inc.push(t.startsWith('*.') && t.length > 2 ? t.slice(1) : t);
      }
    }
    return { inc, exc };
  }

  function itemMatchesSearch(item, parsed) {
    if (!parsed.inc.length && !parsed.exc.length) return true;
    const hay = [
      item.name || '',
      item.ext || '',
      item.folderHint || '',
      folderLabel(item.folderHint || ''),
      item.relPath || '',
      item.displayPath || ''
    ].join('\\n').toLowerCase();
    for (const t of parsed.inc) {
      if (!hay.includes(t)) return false;
    }
    for (const t of parsed.exc) {
      if (hay.includes(t)) return false;
    }
    return true;
  }

  function itemMatchesTime(item, timeFilter, nowMs, todayStartMs) {
    if (!timeFilter || timeFilter === 'all') return true;
    const ts = Number(item.sortTimeMs || item.mtimeMs || 0);
    if (!ts) return false;
    if (timeFilter === 'today') return ts >= todayStartMs;
    if (timeFilter === '24h') return ts >= nowMs - 86400000;
    if (timeFilter === '7d') return ts >= nowMs - 7 * 86400000;
    if (timeFilter === '30d') return ts >= nowMs - 30 * 86400000;
    return true;
  }

  function itemMatchesSize(item, sizeFilter) {
    if (!sizeFilter || sizeFilter === 'all') return true;
    if (item.source === 'dom') return false;
    const sz = Number(item.size || 0);
    if (sizeFilter === 'lt10k') return sz < 10240;
    if (sizeFilter === '10k_1m') return sz >= 10240 && sz < 1048576;
    if (sizeFilter === '1m_10m') return sz >= 1048576 && sz < 10485760;
    if (sizeFilter === 'gt10m') return sz >= 10485760;
    return true;
  }

  function filterItems(skipKey = '') {
    const parsed = skipKey === 'search' ? { inc: [], exc: [] } : parseSearchQuery(state.search);
    const nowMs = Date.now();
    const d = new Date(nowMs);
    d.setHours(0, 0, 0, 0);
    const todayStartMs = d.getTime();
    return state.items.filter(item => {
      if (skipKey !== 'source' && state.sourceFilter !== 'all' && item.source !== state.sourceFilter) return false;
      if (skipKey !== 'kind' && state.filter !== 'all' && item.kind !== state.filter) return false;
      if (skipKey !== 'ext' && state.extFilter !== 'all' && String(item.ext || '') !== state.extFilter) return false;
      if (skipKey !== 'folder' && state.folderFilter !== 'all' && String(item.folderHint || '') !== state.folderFilter) return false;
      if (skipKey !== 'time' && !itemMatchesTime(item, state.timeFilter, nowMs, todayStartMs)) return false;
      if (skipKey !== 'size' && !itemMatchesSize(item, state.sizeFilter)) return false;
      if (skipKey !== 'preview' && state.previewOnly && !item.previewable) return false;
      if (!itemMatchesSearch(item, parsed)) return false;
      return true;
    });
  }

  function sortItemsList(list) {
    const mode = state.sortMode || 'time_desc';
    const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' });
    const byTime = (a, b) => (Number(a.sortTimeMs || a.mtimeMs || 0) - Number(b.sortTimeMs || b.mtimeMs || 0)) || ((a.refSeq || 0) - (b.refSeq || 0));
    const out = [...list];
    out.sort((a, b) => {
      if (mode === 'time_asc') return byTime(a, b) || byName(a, b);
      if (mode === 'name_asc') return byName(a, b) || byTime(b, a);
      if (mode === 'name_desc') return byName(b, a) || byTime(b, a);
      if (mode === 'size_desc') return (Number(b.size || 0) - Number(a.size || 0)) || byName(a, b);
      if (mode === 'size_asc') return (Number(a.size || 0) - Number(b.size || 0)) || byName(a, b);
      return byTime(b, a) || byName(a, b);
    });
    return out;
  }

  function filteredItems() {
    return sortItemsList(filterItems(''));
  }

  function activeFilterCount(includeSearch = true, includeKind = true) {
    let n = 0;
    if (includeKind && state.filter !== 'all') n += 1;
    if (state.sourceFilter !== 'all') n += 1;
    if (state.extFilter !== 'all') n += 1;
    if (state.folderFilter !== 'all') n += 1;
    if (state.timeFilter !== 'all') n += 1;
    if (state.sizeFilter !== 'all') n += 1;
    if (state.previewOnly) n += 1;
    if (includeSearch && state.search.trim()) n += 1;
    return n;
  }

  function sortLabel(mode) {
    if (mode === 'time_asc') return tr('sortTimeAsc');
    if (mode === 'name_asc') return tr('sortNameAsc');
    if (mode === 'name_desc') return tr('sortNameDesc');
    if (mode === 'size_desc') return tr('sortSizeDesc');
    if (mode === 'size_asc') return tr('sortSizeAsc');
    return tr('sortTimeDesc');
  }

  function timeLabel(v) {
    if (v === 'today') return tr('timeToday');
    if (v === '24h') return tr('time24h');
    if (v === '7d') return tr('time7d');
    if (v === '30d') return tr('time30d');
    return tr('timeAll');
  }

  function sizeLabel(v) {
    if (v === 'lt10k') return tr('sizeLt10k');
    if (v === '10k_1m') return tr('size10k1m');
    if (v === '1m_10m') return tr('size1m10m');
    if (v === 'gt10m') return tr('sizeGt10m');
    return tr('sizeAll');
  }

  function kindLabel(k) {
    if (k === 'image') return tr('tabImage');
    if (k === 'media') return tr('tabMedia');
    if (k === 'package') return tr('tabPackage');
    if (k === 'code') return tr('tabCode');
    if (k === 'doc') return tr('tabDoc');
    if (k === 'other') return tr('tabOther');
    return tr('tabAll');
  }

  function folderLabel(raw) {
    if (!raw) return '';
    if (raw === '会话根目录' && state.lang === 'en') return tr('convRoot');
    return raw;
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
    wallView?.render(updateFilterChrome(), 'reset');
  }

  function flipSortDirection(key) {
    const mode = state.sortMode;
    const next = mode.startsWith(key + '_')
      ? (mode.endsWith('_desc') ? 'asc' : 'desc')
      : (key === 'name' ? 'asc' : 'desc');
    changeWall('sortMode', key + '_' + next);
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

  function appendHighlightedText(parent, lineText, queryLow) {
    if (!queryLow) {
      parent.appendChild(document.createTextNode(lineText));
      return 0;
    }
    const low = lineText.toLowerCase();
    let pos = 0;
    let hits = 0;
    while (pos < lineText.length) {
      const idx = low.indexOf(queryLow, pos);
      if (idx < 0) {
        parent.appendChild(document.createTextNode(lineText.slice(pos)));
        break;
      }
      if (idx > pos) parent.appendChild(document.createTextNode(lineText.slice(pos, idx)));
      const mark = document.createElement('mark');
      mark.className = 'ptmod-ci-mark';
      mark.textContent = lineText.slice(idx, idx + queryLow.length);
      parent.appendChild(mark);
      hits += 1;
      pos = idx + queryLow.length;
    }
    return hits;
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
      matchCount += appendHighlightedText(lt, line || ' ', q);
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

    try {
      const data = await request('preview', { cid: state.cid, id: item.id });
      if (data.ok) {
        fullText = data.text + (data.truncated ? tr('pvTruncated') : '');
        renderPreviewText(scrollEl, statEl, fullText, filterInp.value);
      } else {
        fullText = data.binary ? tr('pvBinary') : (data.error || tr('pvReadFail'));
        initPre.textContent = fullText;
        scrollEl.replaceChildren(initPre);
      }
    } catch {
      fullText = tr('pvLoadFail');
      initPre.textContent = fullText;
      scrollEl.replaceChildren(initPre);
    }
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

  const createView = ${createWallView.toString()};
  const icons = (${createWallIcons.toString()})();
  let wallView = null;
  const pane = ${pane ? '(' + createPaneController.toString() + ')({ state, tr, fmtTime, request, load: fetchImages, render: renderDrawer })' : 'null'};
  const drag = (${createWallDrag.toString()})({
    channel: ${JSON.stringify(dragChannel)},
    state, pane, tr, request, getCid, showToast, detectThemeMode, fileIcon: icons.fileIcon,
    composer: ${pane ? 'null' : '(' + createComposer.toString() + ')()'}
  });

  function changeWall(field, value) {
    if (state[field] === value) return;
    state[field] = value;
    if (PREF_KEYS[field]) {
      const stored = field === 'filtersOpen' ? (value ? '1' : '0') : value;
      try { localStorage.setItem(PREF_KEYS[field], stored); } catch {}
    }
    if (field === 'lang') {
      pane?.labels();
      updateButtonState();
    }
    let reason = 'reset';
    if (field === 'view' || field === 'density') reason = 'layout';
    if (field === 'filtersOpen' || field === 'lang') reason = field;
    wallView.render(updateFilterChrome(), reason);
  }

  function updateFilterChrome() {
    const hasMediaAny = state.items.some(x => x.kind === 'media');
    const hasOtherAny = state.items.some(x => x.kind === 'other');
    if (state.filter === 'media' && !hasMediaAny) state.filter = 'all';
    if (state.filter === 'other' && !hasOtherAny) state.filter = 'all';

    const items = filteredItems();
    return { items, shownCount: items.length, hasMediaAny, hasOtherAny };
  }

  function renderDrawer() {
    let drawer = document.getElementById(DRAWER_ID);
    if (!state.drawerOpen) {
      drag.cancel();
      wallView?.closeMenu();
      wallView = null;
      drawer?.remove();
      updateButtonState();
      return;
    }

    if (!drawer) {
      drawer = document.createElement('div');
      drawer.id = DRAWER_ID;
      drawer.className = pane ? 'ptmod-ci-pane ptmod-ci-wall' : 'ptmod-ci-drawer ptmod-ci-wall';
      drawer.setAttribute('data-agy-ext-root', EXT_ID);
      wallView = createView(drawer, {
        state, pane, drag, tr, ...icons, fmtTime, fmtSize, folderLabel, sourceLabel, sortLabel,
        timeLabel, sizeLabel, kindLabel, filterItems, activeFilterCount, resetAllFilters,
        change: changeWall, sortColumn: flipSortDirection,
        refresh: () => { if (pane) void pane.refresh(); else void fetchImages(true); },
        close: () => { state.drawerOpen = false; renderDrawer(); },
        openImage: openLightbox, openMedia: openMediaModal, openText: openCodePreview,
        jump: scrollToItem, copy: copyText, reveal: revealItem
      });
      document.body.appendChild(drawer);
    }
    drawer.setAttribute('data-ptmod-theme', detectThemeMode());
    wallView.render(updateFilterChrome(), 'refresh');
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

  function isEditableTarget(el) {
    if (!el) return false;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName || '')) return true;
    return Boolean(el.isContentEditable || el.closest?.('[contenteditable="true"]'));
  }

  const onKeyDown = e => {
    if (e.key === 'Escape') {
      if (state.mediaItem) { closeMedia(); return; }
      if (state.previewItem) { closePreview(); return; }
      if (state.lightboxIdx >= 0) { closeLightbox(); return; }
      if (wallView?.closeMenu(true)) { e.preventDefault(); return; }
      if (!pane && state.drawerOpen) { state.drawerOpen = false; renderDrawer(); return; }
    }
    if (!pane && e.altKey && !e.ctrlKey && !e.metaKey && String(e.key).toLowerCase() === 'i') {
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
    }
  };
  document.addEventListener('keydown', onKeyDown);

  state.ensureMounted = () => {
    if (pane) return;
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
    drag.stop();
    pane?.stop();
    document.removeEventListener('keydown', onKeyDown);
    wallView?.closeMenu();
    wallView = null;
    closeMedia();
    document.getElementById(BTN_ID)?.remove();
    document.getElementById(DRAWER_ID)?.remove();
    document.getElementById(LIGHTBOX_ID)?.remove();
    document.getElementById(PREVIEW_ID)?.remove();
    document.getElementById(MEDIA_ID)?.remove();
    document.getElementById('ptmod-ci-float-toast')?.remove();
    document.getElementById(STYLE_ID)?.remove();
  };

  if (pane) {
    renderDrawer();
    boot?.remove();
    pane.start();
  } else {
    ensureButton();
    void fetchImages();
  }
  state.pollTimer = setInterval(() => {
    if (!state.active) return;
    if (pane) { pane.poll(); return; }
    ensureButton();
    const curCid = getCid();
    if (curCid !== state.cid || state.drawerOpen) {
      void fetchImages();
    }
  }, 4000);

  return { status: 'mounted', cid: getCid() };
})()`;
}

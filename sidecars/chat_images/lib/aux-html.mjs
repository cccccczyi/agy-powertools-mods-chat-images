import {
  buildSharedUiScript,
  FILTERS_OPEN_KEY,
  LANG_STORAGE_KEY,
  mergeI18n,
  PLUGIN_VERSION,
  SORT_MODE_KEY
} from './shared-ui.mjs';

const AUX_I18N = mergeI18n({
  zh: {
    title: '会话文件墙',
    langSwitch: 'EN',
    empty: '暂无匹配的文件资源。',
    jump: '定位',
    view: '查看',
    play: '播放',
    path: '路径',
    folder: '位置',
    jumpMissing: '当前页面未渲染该历史项，可直接查看或点「位置」。',
    jumpFail: '跳转失败，请确认会话窗口已打开。',
    lbJump: '定位',
    lbFolder: '位置',
    lbClose: '关闭',
    pvLoading: '正在加载文件内容…',
    pvBinary: '检测到二进制内容，无法以纯文本预览，请点「位置」打开原文件。',
    pvReadFail: '读取失败',
    pvLoadFail: '加载失败',
    pvTruncated: '\n\n... [仅预览前 256 KB]',
    pvTruncatedTail: '\n\n... [仅预览后 256 KB]',
    convSearchPh: '筛选会话…',
    convMore: '加载更多',
    convEmpty: '无匹配会话',
    unitItems: '项'
  },
  en: {
    title: 'Chat File Wall',
    langSwitch: '中',
    empty: 'No matching resources.',
    jump: 'Jump',
    view: 'View',
    play: 'Play',
    path: 'Path',
    folder: 'Folder',
    jumpMissing: 'Item is not currently mounted in DOM. Click View or Folder.',
    jumpFail: 'Jump failed; ensure conversation window is open.',
    lbJump: 'Jump',
    lbFolder: 'Folder',
    lbClose: 'Close',
    pvLoading: 'Loading preview…',
    pvBinary: 'Binary file cannot be previewed as text. Click Folder to open it.',
    pvReadFail: 'Read failed',
    pvLoadFail: 'Load failed',
    pvTruncated: '\n\n... [Capped at first 256 KB]',
    pvTruncatedTail: '\n\n... [Capped at last 256 KB]',
    convSearchPh: 'Filter chats…',
    convMore: 'Load more',
    convEmpty: 'No matching chats',
    unitItems: ''
  }
});

export function renderAuxPaneHtml({ apiBase, token, version = PLUGIN_VERSION }) {
  const cfg = JSON.stringify({ apiBase, token, version });
  const i18nJson = JSON.stringify(AUX_I18N);
  const sharedScript = buildSharedUiScript();
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>会话文件墙</title>
<script src="/preload.js"></script>
<style>
:root{color-scheme:light dark;--bg:var(--background,#111318);--fg:var(--foreground,#f1f5f9);--muted:var(--muted-foreground,#94a3b8);--border:var(--border,rgba(255,255,255,.12));--card:var(--card,rgba(255,255,255,.04));--primary:var(--primary,#3b82f6);--secondary:var(--secondary,rgba(255,255,255,.06));}
*{box-sizing:border-box;margin:0;padding:0}
body{padding:12px;background:var(--bg);color:var(--fg);font:12.5px/1.5 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei UI",sans-serif;}
.top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;border-bottom:1px solid var(--border);margin-bottom:10px;}
.top-acts{display:flex;align-items:center;gap:5px;}
h1{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.bar{display:flex;gap:6px;margin-bottom:8px;align-items:center;flex-wrap:wrap;}
.conv-search{flex:0 0 112px;min-width:86px;background:color-mix(in srgb,var(--fg) 4%,transparent);}
.conv-more{flex:0 0 auto;font-size:11.5px;padding:5px 8px;background:transparent;color:var(--muted);white-space:nowrap;}
.conv-more:hover{border-color:var(--primary);color:var(--fg);}
.lb-speed{flex:0 0 auto;min-width:0;width:auto;padding:4px 6px;font-size:11px;background:rgba(255,255,255,.08);color:#f8fafc;border-color:rgba(255,255,255,.2);}
.img-err{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;width:100%;height:100%;padding:8px;text-align:center;color:var(--muted);font-size:10.5px;}
.lb-err{padding:24px 28px;border-radius:10px;background:rgba(20,22,28,.86);border:1px solid rgba(255,255,255,.14);color:#e2e8f0;font-size:13px;}
.search-bar{display:flex;gap:6px;margin-bottom:8px;align-items:center;}
select,button,input{font:inherit;border-radius:7px;border:1px solid var(--border);background:var(--card);color:var(--fg);padding:5px 8px;}
button{cursor:pointer}
select{flex:1;min-width:130px;max-width:100%;}
.search{flex:1;min-width:0;background:color-mix(in srgb,var(--fg) 4%,transparent);}
.ftoggle,.resetbtn{flex:0 0 auto;font-size:11.5px;padding:5px 8px;background:transparent;color:var(--muted);white-space:nowrap;}
.ftoggle:hover,.resetbtn:hover{border-color:var(--primary);color:var(--fg);}
.ftoggle[data-open="1"],.ftoggle[data-active="1"]{background:color-mix(in srgb,var(--primary) 16%,transparent);border-color:color-mix(in srgb,var(--primary) 55%,var(--border));color:var(--fg);}
.filters{display:flex;flex-direction:column;gap:6px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--border);}
.filters-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:6px;}
.fsel,.srcsel{width:100%;min-width:0;height:28px;padding:0 6px;font-size:11.5px;flex:none;}
.filters-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:22px;}
.pvtoggle{border-radius:999px;padding:2px 9px;font-size:11px;background:transparent;color:var(--muted);white-space:nowrap;}
.pvtoggle:hover{border-color:var(--primary);color:var(--fg);}
.pvtoggle[data-active="1"]{background:var(--primary);border-color:var(--primary);color:#fff;}
.fstat-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0;}
.copyall{border-radius:999px;padding:2px 8px;font-size:10.5px;background:transparent;color:var(--muted);white-space:nowrap;}
.copyall:hover{border-color:var(--primary);color:var(--fg);}
.fstat{font-size:11px;color:var(--muted);white-space:nowrap;}
.chips{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px;}
.chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 7px;border-radius:999px;font-size:10.5px;border:1px solid color-mix(in srgb,var(--primary) 45%,var(--border));background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.chip:hover{border-color:var(--primary);}
.empty-btn{margin-top:10px;padding:5px 12px;font-size:11.5px;background:var(--secondary);}
.empty-btn:hover{border-color:var(--primary);}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;}
.tab{border-radius:999px;padding:3px 10px;font-size:11.5px;background:transparent;color:var(--muted)}
.tab[data-active="1"]{background:var(--primary);border-color:var(--primary);color:#fff}
.notice{display:none;margin-bottom:10px;padding:7px 10px;border-radius:8px;font-size:11.5px;background:color-mix(in srgb,var(--primary) 16%,var(--card));border:1px solid var(--border);}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:10px;}
.card{border:1px solid var(--border);border-radius:9px;background:var(--card);overflow:hidden;display:flex;flex-direction:column;}
.thumb-wrap,.fbadge{position:relative;width:100%;height:110px;background:rgba(0,0,0,.2);cursor:pointer;overflow:hidden;}
.thumb{width:100%;height:100%;object-fit:cover;display:block;}
.fbadge{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:8px;text-align:center;}
.tag{position:absolute;top:6px;left:6px;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:600;background:rgba(15,23,42,.82);color:#e2e8f0;}
.tag.upload{background:rgba(37,99,235,.88);color:#fff;}
.tag.artifact{background:rgba(5,150,105,.88);color:#fff;}
.tag.scratch{background:rgba(71,85,105,.88);color:#fff;}
.tag.ref{background:rgba(124,58,237,.88);color:#fff;}
.ext{padding:3px 9px;border-radius:6px;font-size:12px;font-weight:700;background:rgba(99,102,241,.22);color:#a5b4fc;border:1px solid rgba(129,140,248,.35);}
.ext.package{background:rgba(245,158,11,.22);color:#fcd34d;border-color:rgba(251,191,36,.35);}
.ext.media{background:rgba(236,72,153,.22);color:#f9a8d4;border-color:rgba(244,114,182,.35);}
.ext.doc{background:rgba(16,185,129,.22);color:#6ee7b7;border-color:rgba(52,211,153,.35);}
.ext.other{background:rgba(148,163,184,.22);color:#cbd5e1;border-color:rgba(148,163,184,.35);}
body[data-ptmod-theme="light"] .thumb-wrap,body[data-ptmod-theme="light"] .fbadge{background:rgba(15,23,42,.05);}
body[data-ptmod-theme="light"] .ext{background:rgba(79,70,229,.12);color:#3730a3;border-color:rgba(79,70,229,.28);}
body[data-ptmod-theme="light"] .ext.package{background:rgba(217,119,6,.13);color:#92400e;border-color:rgba(217,119,6,.3);}
body[data-ptmod-theme="light"] .ext.media{background:rgba(190,24,93,.12);color:#9d174d;border-color:rgba(190,24,93,.28);}
body[data-ptmod-theme="light"] .ext.doc{background:rgba(5,150,105,.12);color:#065f46;border-color:rgba(5,150,105,.28);}
body[data-ptmod-theme="light"] .ext.other{background:rgba(71,85,105,.12);color:#334155;border-color:rgba(71,85,105,.26);}
body[data-ptmod-theme="light"] .fsel,body[data-ptmod-theme="light"] .srcsel{background:var(--bg,#fff);}
body[data-ptmod-theme="light"] .ftoggle[data-open="1"],body[data-ptmod-theme="light"] .ftoggle[data-active="1"],body[data-ptmod-theme="light"] .chip{color:#1e293b;}
.media-player{width:100%;max-width:86vw;max-height:74vh;border-radius:8px;outline:none;background:#000;}
.folder{font-size:10.5px;color:var(--muted);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.meta{padding:6px 8px;font-size:11px;display:flex;flex-direction:column;gap:2px}
.name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500}
.sub{color:var(--muted);font-size:10.5px;display:flex;justify-content:space-between;gap:4px;}
.acts{display:flex;gap:4px;padding:0 7px 8px}
.acts button{flex:1;min-width:0;font-size:10.5px;padding:4px 3px;background:var(--secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.acts button:hover{border-color:var(--primary)}
.empty{grid-column:1 / -1;padding:28px 12px;text-align:center;color:var(--muted)}
.modal{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.84);backdrop-filter:blur(6px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px;}
.lb-stage{flex:1;width:100%;display:flex;align-items:center;justify-content:center;overflow:auto;}
.lb-img{max-width:94vw;max-height:78vh;object-fit:contain;border-radius:8px;cursor:zoom-in;}
.lb-img.zoomed{max-width:none;max-height:none;cursor:zoom-out;}
.lb-bar{margin-top:10px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center;padding:7px 10px;border-radius:9px;background:rgba(20,22,28,.92);border:1px solid rgba(255,255,255,.14);color:#f8fafc;font-size:11.5px;}
.pv-box{width:100%;height:100%;max-width:860px;max-height:92vh;display:flex;flex-direction:column;border-radius:10px;background:var(--bg);color:var(--fg);border:1px solid var(--border);overflow:hidden;}
.pv-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid var(--border);}
.pv-hdr-btns{display:flex;gap:5px;flex-wrap:wrap;flex-shrink:0;}
.pv-bar{display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--border);}
.pv-scroll{flex:1;min-height:0;overflow:auto;padding:8px 0;}
.pv-pre{margin:0;padding:4px 12px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word;user-select:text;}
.pv-line{display:flex;align-items:flex-start;padding:0 12px 0 6px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;line-height:1.5;user-select:text;}
.pv-ln{flex:0 0 42px;padding-right:8px;text-align:right;color:var(--muted);user-select:none;font-size:10.5px;}
.pv-lt{flex:1;min-width:0;white-space:pre-wrap;word-break:break-word;}
mark{background:rgba(245,158,11,.35);color:inherit;border-radius:2px;padding:0 1px;}
</style>
</head>
<body>
<div class="top">
  <h1 id="titleTxt">会话文件墙</h1>
  <div class="top-acts">
    <button id="langBtn" type="button">EN</button>
    <button id="sortBtn" type="button">最新在前</button>
    <button id="refreshBtn" type="button">刷新</button>
  </div>
</div>
<div class="bar">
  <input id="convSearchInp" class="conv-search" type="search" placeholder="筛选会话…">
  <select id="convSel"></select>
  <button id="convMoreBtn" class="conv-more" type="button" style="display:none">加载更多</button>
</div>
<div class="search-bar">
  <input id="searchInp" class="search" type="search" placeholder="搜索名称/路径/扩展名，支持空格与 -排除…">
  <button id="filterToggle" class="ftoggle" type="button">筛选</button>
  <button id="resetBtn" class="resetbtn" type="button" style="display:none">重置</button>
</div>
<div id="filtersBox" class="filters">
  <div class="filters-grid">
    <select id="srcSel" class="srcsel"></select>
    <select id="extSel" class="fsel"></select>
    <select id="folderSel" class="fsel"></select>
    <select id="timeSel" class="fsel"></select>
    <select id="sizeSel" class="fsel"></select>
    <select id="sortSel" class="fsel"></select>
  </div>
  <div class="filters-foot">
    <button id="pvToggle" class="pvtoggle" type="button">仅可预览</button>
    <div class="fstat-wrap">
      <button id="copyAllBtn" class="copyall" type="button" style="display:none">复制全部路径</button>
      <span id="fStat" class="fstat"></span>
    </div>
  </div>
</div>
<div id="chips" class="chips" style="display:none"></div>
<div id="tabs" class="tabs"></div>
<div id="notice" class="notice"></div>
<div id="grid" class="grid"></div>
<script>
(() => {
const CFG = ${cfg};
const LANG_KEY = ${JSON.stringify(LANG_STORAGE_KEY)};
const FILTERS_OPEN_KEY = ${JSON.stringify(FILTERS_OPEN_KEY)};
const SORT_KEY = ${JSON.stringify(SORT_MODE_KEY)};
const I18N = ${i18nJson};
${sharedScript}

const state = {
  lang: readLangStorage(LANG_KEY),
  filtersOpen: readBoolStorage(FILTERS_OPEN_KEY, true),
  filter: 'all',
  sourceFilter: 'all',
  extFilter: 'all',
  folderFilter: 'all',
  timeFilter: 'all',
  sizeFilter: 'all',
  previewOnly: false,
  search: '',
  sortMode: readSortStorage(SORT_KEY)
};
let curItems = [];
let curConvs = [];
let convLimit = 24;
let convHasMore = false;
let lbIdx = -1;
let lbZoomed = false;
let noticeTimer = null;

function tr(k, vars) { return translateKey(I18N, state.lang, k, vars); }
function curFolderLabel(raw) { return folderLabel(raw, state.lang, tr('convRoot')); }
function filterItems(skipKey) { return filterItemsList(curItems, state, skipKey || '', tr('convRoot')); }
function getFiltered() { return sortItemsList(filterItems(''), state.sortMode); }

function updateThemeAttr() {
  try {
    const bg = getComputedStyle(document.body).backgroundColor || '';
    const m = bg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/i);
    if (m) {
      const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
      document.body.setAttribute('data-ptmod-theme', lum >= 140 ? 'light' : 'dark');
    }
  } catch {}
}

const titleTxt = document.getElementById('titleTxt');
const langBtn = document.getElementById('langBtn');
const sortBtn = document.getElementById('sortBtn');
const refreshBtn = document.getElementById('refreshBtn');
const convSearchInp = document.getElementById('convSearchInp');
const convSel = document.getElementById('convSel');
const convMoreBtn = document.getElementById('convMoreBtn');
const searchInp = document.getElementById('searchInp');
const filterToggle = document.getElementById('filterToggle');
const resetBtn = document.getElementById('resetBtn');
const filtersBox = document.getElementById('filtersBox');
const srcSel = document.getElementById('srcSel');
const extSel = document.getElementById('extSel');
const folderSel = document.getElementById('folderSel');
const timeSel = document.getElementById('timeSel');
const sizeSel = document.getElementById('sizeSel');
const sortSel = document.getElementById('sortSel');
const pvToggle = document.getElementById('pvToggle');
const copyAllBtn = document.getElementById('copyAllBtn');
const fStat = document.getElementById('fStat');
const chipsEl = document.getElementById('chips');
const tabsEl = document.getElementById('tabs');
const noticeEl = document.getElementById('notice');
const grid = document.getElementById('grid');

function showNotice(msg) {
  noticeEl.textContent = msg;
  noticeEl.style.display = 'block';
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { noticeEl.style.display = 'none'; }, 3200);
}
async function copyText(txt, okMsg) {
  try { await navigator.clipboard.writeText(String(txt || '')); showNotice(okMsg); }
  catch { showNotice(tr('copyFail')); }
}
function srcLabel(src) {
  if (src === 'upload') return tr('srcUpload');
  if (src === 'artifact') return tr('srcArtifact');
  if (src === 'scratch') return tr('srcScratch');
  if (src === 'ref') return tr('srcRef');
  return src || '';
}

function resetAllFilters() {
  state.search = '';
  searchInp.value = '';
  state.filter = 'all';
  state.sourceFilter = 'all';
  state.extFilter = 'all';
  state.folderFilter = 'all';
  state.timeFilter = 'all';
  state.sizeFilter = 'all';
  state.previewOnly = false;
  renderItems();
}

function applyChromeLabels() {
  titleTxt.textContent = tr('title');
  langBtn.textContent = tr('langSwitch');
  sortBtn.textContent = sortLabel(state.sortMode, tr);
  sortBtn.title = tr('sortTip');
  refreshBtn.textContent = tr('refresh');
  convSearchInp.placeholder = tr('convSearchPh');
  convMoreBtn.textContent = tr('convMore');
  searchInp.placeholder = tr('searchPh');
  filterToggle.title = tr('filterTip');
  resetBtn.textContent = tr('resetFilters');
  populateStaticSelect(timeSel, [['all', tr('timeAll')], ['today', tr('timeToday')], ['24h', tr('time24h')], ['7d', tr('time7d')], ['30d', tr('time30d')]], state.timeFilter);
  populateStaticSelect(sizeSel, [['all', tr('sizeAll')], ['lt10k', tr('sizeLt10k')], ['10k_1m', tr('size10k1m')], ['1m_10m', tr('size1m10m')], ['gt10m', tr('sizeGt10m')]], state.sizeFilter);
  populateStaticSelect(sortSel, [['time_desc', tr('sortTimeDesc')], ['time_asc', tr('sortTimeAsc')], ['name_asc', tr('sortNameAsc')], ['name_desc', tr('sortNameDesc')], ['size_desc', tr('sortSizeDesc')], ['size_asc', tr('sortSizeAsc')]], state.sortMode);
}

function renderConvOptions(preserveCid) {
  const prev = preserveCid || convSel.value;
  const q = String(convSearchInp.value || '').trim().toLowerCase();
  const visible = q
    ? curConvs.filter(c => String(c.title || '').toLowerCase().includes(q) || String(c.cid || '').toLowerCase().includes(q))
    : curConvs;
  convSel.replaceChildren();
  if (!visible.length) {
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = tr('convEmpty');
    emptyOpt.disabled = true;
    emptyOpt.selected = true;
    convSel.appendChild(emptyOpt);
  } else {
    for (const c of visible) {
      const opt = document.createElement('option');
      opt.value = c.cid;
      const ts = fmtTime(c.latestMtime, false);
      const labelHead = c.title ? (c.title + ' · ') : '';
      const countLabel = c.count + tr('unitItems');
      opt.textContent = labelHead + countLabel + ' (' + c.cid.slice(0, 8) + ') · ' + ts;
      convSel.appendChild(opt);
    }
    if (prev && visible.some(x => x.cid === prev)) convSel.value = prev;
  }
  convMoreBtn.style.display = convHasMore && convLimit < 100 ? '' : 'none';
}

async function loadConvs() {
  const prev = convSel.value;
  const r = await fetch(CFG.apiBase + '/api/conversations?limit=' + convLimit + '&token=' + encodeURIComponent(CFG.token));
  const data = await r.json();
  curConvs = data.conversations || [];
  convHasMore = Boolean(data.hasMore);
  renderConvOptions(prev);
  await loadItems();
}

async function loadItems() {
  const cid = convSel.value;
  if (!cid) { curItems = []; renderItems(); return; }
  const r = await fetch(CFG.apiBase + '/api/resources?cid=' + encodeURIComponent(cid) + '&fresh=1&token=' + encodeURIComponent(CFG.token));
  const data = await r.json();
  curItems = Array.isArray(data.items) ? data.items : [];
  renderItems();
}

function closeModals() {
  lbIdx = -1;
  lbZoomed = false;
  const m = document.getElementById('auxModal');
  if (m) {
    m.querySelectorAll('video,audio').forEach(el => { try { el.pause(); el.removeAttribute('src'); el.load(); } catch {} });
    m.remove();
  }
}

function openMediaModal(item) {
  closeModals();
  const cid = convSel.value;
  const modal = document.createElement('div');
  modal.id = 'auxModal';
  modal.className = 'modal';
  document.body.appendChild(modal);
  const stage = document.createElement('div');
  stage.className = 'lb-stage';
  stage.addEventListener('click', e => { if (e.target === stage) closeModals(); });
  const q = item.relPath ? ('&rel=' + encodeURIComponent(item.relPath)) : ('&id=' + encodeURIComponent(item.id));
  const src = CFG.apiBase + '/api/file?cid=' + encodeURIComponent(cid) + q + '&token=' + encodeURIComponent(CFG.token);
  const el = document.createElement(item.mediaType === 'video' ? 'video' : 'audio');
  el.className = 'media-player';
  el.controls = true;
  el.preload = 'metadata';
  el.autoplay = true;
  el.src = src;
  el.addEventListener('click', e => e.stopPropagation());
  stage.appendChild(el);
  modal.appendChild(stage);
  const bar = document.createElement('div');
  bar.className = 'lb-bar';
  const lbl = document.createElement('span');
  lbl.textContent = item.name + (item.size ? ' (' + fmtSize(item.size) + ')' : '');
  bar.appendChild(lbl);
  const speedSel = document.createElement('select');
  speedSel.className = 'lb-speed';
  speedSel.title = tr('mediaSpeedTip');
  populateStaticSelect(speedSel, [['0.75', '0.75x'], ['1', '1x'], ['1.25', '1.25x'], ['1.5', '1.5x'], ['2', '2x']], '1');
  speedSel.addEventListener('click', e => e.stopPropagation());
  speedSel.addEventListener('change', () => { el.playbackRate = Number(speedSel.value) || 1; });
  bar.appendChild(speedSel);
  const mk = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
  bar.appendChild(mk(tr('lbJump'), async () => { closeModals(); await doJump(cid, item); }));
  if (item.displayPath) bar.appendChild(mk(tr('pvCopyPath'), () => { void copyText(item.displayPath, tr('copiedPath')); }));
  bar.appendChild(mk(tr('lbFolder'), () => { doReveal(cid, item.id); }));
  bar.appendChild(mk(tr('lbClose'), closeModals));
  modal.appendChild(bar);
}

function renderLightbox(imgList) {
  const cid = convSel.value;
  const item = imgList[lbIdx];
  if (!item) { closeModals(); return; }
  let modal = document.getElementById('auxModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'auxModal';
    modal.className = 'modal';
    document.body.appendChild(modal);
  }
  modal.querySelectorAll('video,audio').forEach(el => { try { el.pause(); el.removeAttribute('src'); el.load(); } catch {} });
  modal.replaceChildren();
  const stage = document.createElement('div');
  stage.className = 'lb-stage';
  stage.addEventListener('click', e => { if (e.target === stage) closeModals(); });
  const q = item.relPath ? ('&rel=' + encodeURIComponent(item.relPath)) : ('&id=' + encodeURIComponent(item.id));
  const src = CFG.apiBase + '/api/file?cid=' + encodeURIComponent(cid) + q + '&token=' + encodeURIComponent(CFG.token);
  const img = document.createElement('img');
  img.className = 'lb-img' + (lbZoomed ? ' zoomed' : '');
  img.src = src;
  img.alt = item.name;
  img.addEventListener('error', () => {
    const err = document.createElement('div');
    err.className = 'lb-err';
    err.textContent = tr('imgLoadFail') + ': ' + item.name;
    stage.replaceChildren(err);
  });
  img.addEventListener('click', e => { e.stopPropagation(); lbZoomed = !lbZoomed; img.className = 'lb-img' + (lbZoomed ? ' zoomed' : ''); });
  stage.appendChild(img);
  modal.appendChild(stage);

  const bar = document.createElement('div');
  bar.className = 'lb-bar';
  const lbl = document.createElement('span');
  lbl.textContent = (lbIdx + 1) + '/' + imgList.length + ' · ' + item.name + (item.size ? ' (' + fmtSize(item.size) + ')' : '');
  bar.appendChild(lbl);
  const mk = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
  bar.appendChild(mk(tr('lbPrev'), () => { lbIdx = (lbIdx - 1 + imgList.length) % imgList.length; renderLightbox(imgList); }));
  bar.appendChild(mk(tr('lbNext'), () => { lbIdx = (lbIdx + 1) % imgList.length; renderLightbox(imgList); }));
  bar.appendChild(mk(tr('lbJump'), async () => { closeModals(); await doJump(cid, item); }));
  bar.appendChild(mk(tr('lbFolder'), () => { doReveal(cid, item.id); }));
  bar.appendChild(mk(tr('lbClose'), closeModals));
  modal.appendChild(bar);
}

function renderPvBody(scrollEl, statEl, fullText, q) {
  scrollEl.replaceChildren();
  const qLow = String(q || '').trim().toLowerCase();
  const lines = fullText.split(/\\r?\\n/);
  if (lines.length > 1500) {
    const pre = document.createElement('pre');
    pre.className = 'pv-pre';
    if (!qLow) { pre.textContent = fullText; statEl.textContent = lines.length + ' lines'; }
    else {
      const m = lines.filter(l => l.toLowerCase().includes(qLow));
      pre.textContent = m.length ? m.join('\\n') : tr('pvNoMatch');
      statEl.textContent = tr('pvMatches', { n: m.length });
    }
    scrollEl.appendChild(pre);
    return;
  }
  let hits = 0;
  for (let i = 0; i < lines.length; i++) {
    if (qLow && !lines[i].toLowerCase().includes(qLow)) continue;
    const row = document.createElement('div');
    row.className = 'pv-line';
    const ln = document.createElement('span');
    ln.className = 'pv-ln';
    ln.textContent = String(i + 1);
    const lt = document.createElement('span');
    lt.className = 'pv-lt';
    hits += appendHighlightedText(lt, lines[i] || ' ', qLow, '');
    row.appendChild(ln);
    row.appendChild(lt);
    scrollEl.appendChild(row);
  }
  if (qLow && hits === 0) {
    const emp = document.createElement('pre');
    emp.className = 'pv-pre';
    emp.textContent = tr('pvNoMatch');
    scrollEl.appendChild(emp);
  }
  statEl.textContent = qLow ? tr('pvMatches', { n: hits }) : (lines.length + ' lines');
}

async function openPreview(item) {
  closeModals();
  const cid = convSel.value;
  const modal = document.createElement('div');
  modal.id = 'auxModal';
  modal.className = 'modal';
  modal.addEventListener('click', e => { if (e.target === modal) closeModals(); });
  document.body.appendChild(modal);
  const box = document.createElement('div');
  box.className = 'pv-box';
  const hdr = document.createElement('div');
  hdr.className = 'pv-hdr';
  const left = document.createElement('div');
  left.style.minWidth = '0';
  const nm = document.createElement('div');
  nm.style.fontWeight = '600';
  nm.textContent = item.name;
  const pth = document.createElement('div');
  pth.className = 'folder';
  pth.textContent = item.displayPath || item.folderHint || '';
  left.appendChild(nm);
  left.appendChild(pth);
  hdr.appendChild(left);

  let fullText = tr('pvLoading');
  let pvTail = false;
  const btns = document.createElement('div');
  btns.className = 'pv-hdr-btns';
  const mk = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', fn); return b; };
  const tailBtn = mk(tr('pvViewTail'), () => { void loadPreview(!pvTail); });
  tailBtn.style.display = 'none';
  btns.appendChild(tailBtn);
  btns.appendChild(mk(tr('pvCopyBody'), () => { void copyText(fullText, tr('copiedText')); }));
  if (item.displayPath) btns.appendChild(mk(tr('pvCopyPath'), () => { void copyText(item.displayPath, tr('copiedPath')); }));
  btns.appendChild(mk(tr('lbFolder'), () => { doReveal(cid, item.id); }));
  btns.appendChild(mk(tr('lbClose'), closeModals));
  hdr.appendChild(btns);

  const bar = document.createElement('div');
  bar.className = 'pv-bar';
  const fInp = document.createElement('input');
  fInp.type = 'search';
  fInp.className = 'search';
  fInp.placeholder = tr('pvFilterPh');
  const stat = document.createElement('span');
  stat.className = 'folder';
  bar.appendChild(fInp);
  bar.appendChild(stat);

  const scrollEl = document.createElement('div');
  scrollEl.className = 'pv-scroll';
  const initPre = document.createElement('pre');
  initPre.className = 'pv-pre';
  initPre.textContent = fullText;
  scrollEl.appendChild(initPre);

  box.appendChild(hdr);
  box.appendChild(bar);
  box.appendChild(scrollEl);
  modal.appendChild(box);
  fInp.addEventListener('input', () => { renderPvBody(scrollEl, stat, fullText, fInp.value); });

  const loadPreview = async wantTail => {
    pvTail = Boolean(wantTail);
    fullText = tr('pvLoading');
    initPre.textContent = fullText;
    scrollEl.replaceChildren(initPre);
    try {
      const r = await fetch(CFG.apiBase + '/api/preview?cid=' + encodeURIComponent(cid) + '&id=' + encodeURIComponent(item.id) + (pvTail ? '&tail=1' : '') + '&token=' + encodeURIComponent(CFG.token));
      const d = await r.json();
      if (d.ok) {
        pvTail = Boolean(d.tail);
        tailBtn.style.display = d.truncated ? '' : 'none';
        tailBtn.textContent = pvTail ? tr('pvViewHead') : tr('pvViewTail');
        fullText = d.text + (d.truncated ? (pvTail ? tr('pvTruncatedTail') : tr('pvTruncated')) : '');
        renderPvBody(scrollEl, stat, fullText, fInp.value);
      } else {
        tailBtn.style.display = 'none';
        fullText = d.binary ? tr('pvBinary') : (d.error || tr('pvReadFail'));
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

function doReveal(cid, id) {
  void fetch(CFG.apiBase + '/api/reveal?token=' + encodeURIComponent(CFG.token), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cid, id })
  });
}

async function doJump(cid, item) {
  try {
    const res = await fetch(CFG.apiBase + '/api/jump?token=' + encodeURIComponent(CFG.token), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cid, item })
    });
    const j = await res.json();
    if (!j.ok) showNotice(j.error || tr('jumpMissing'));
  } catch {
    showNotice(tr('jumpFail'));
  }
}

function updateFilterChrome() {
  const hasMediaAny = curItems.some(x => x.kind === 'media');
  const hasOtherAny = curItems.some(x => x.kind === 'other');
  if (state.filter === 'media' && !hasMediaAny) state.filter = 'all';
  if (state.filter === 'other' && !hasOtherAny) state.filter = 'all';

  const stats = computeFacetStats(curItems, state, tr('convRoot'));
  const shownCount = stats.shown.length;
  const totalCount = curItems.length;
  const totalActive = activeFilterCount(state, true, true);
  const panelActive = activeFilterCount(state, false, false);

  sortBtn.textContent = sortLabel(state.sortMode, tr);
  filterToggle.textContent = (state.filtersOpen ? tr('filterCollapse') : tr('filterBtn')) + (panelActive > 0 ? ' (' + panelActive + ')' : '');
  filterToggle.setAttribute('data-open', state.filtersOpen ? '1' : '0');
  filterToggle.setAttribute('data-active', panelActive > 0 ? '1' : '0');
  filterToggle.setAttribute('aria-expanded', state.filtersOpen ? 'true' : 'false');
  resetBtn.style.display = totalActive > 0 ? '' : 'none';
  filtersBox.style.display = state.filtersOpen ? 'flex' : 'none';

  const sCounts = stats.sourceCounts;
  populateStaticSelect(srcSel, [
    ['all', tr('srcAll')],
    ['upload', tr('srcUpload') + ' (' + (sCounts.get('upload') || 0) + ')'],
    ['artifact', tr('srcArtifact') + ' (' + (sCounts.get('artifact') || 0) + ')'],
    ['scratch', tr('srcScratch') + ' (' + (sCounts.get('scratch') || 0) + ')'],
    ['ref', tr('srcRef') + ' (' + (sCounts.get('ref') || 0) + ')']
  ], state.sourceFilter);
  populateFacetCounts(extSel, tr('extAll'), stats.extCounts, v => v, state.extFilter);
  populateFacetCounts(folderSel, tr('folderAll'), stats.folderCounts, curFolderLabel, state.folderFilter);
  timeSel.value = state.timeFilter;
  sizeSel.value = state.sizeFilter;
  sortSel.value = state.sortMode;

  pvToggle.textContent = tr('previewOnly') + ' (' + stats.pvCount + ')';
  pvToggle.setAttribute('data-active', state.previewOnly ? '1' : '0');
  copyAllBtn.textContent = tr('copyAllPaths');
  copyAllBtn.title = tr('copyAllPathsTip');
  copyAllBtn.style.display = shownCount > 0 ? '' : 'none';
  fStat.textContent = totalActive > 0
    ? tr('statFiltered', { shown: shownCount, total: totalCount })
    : tr('statTotal', { total: totalCount });

  chipsEl.replaceChildren();
  const chips = [];
  if (state.filter !== 'all') chips.push([tr('chipKind') + ': ' + kindLabel(state.filter, tr), () => { state.filter = 'all'; }]);
  if (state.sourceFilter !== 'all') chips.push([tr('chipSrc') + ': ' + srcLabel(state.sourceFilter), () => { state.sourceFilter = 'all'; }]);
  if (state.extFilter !== 'all') chips.push([tr('chipExt') + ': ' + state.extFilter, () => { state.extFilter = 'all'; }]);
  if (state.folderFilter !== 'all') chips.push([tr('chipFolder') + ': ' + curFolderLabel(state.folderFilter), () => { state.folderFilter = 'all'; }]);
  if (state.timeFilter !== 'all') chips.push([tr('chipTime') + ': ' + timeLabel(state.timeFilter, tr), () => { state.timeFilter = 'all'; }]);
  if (state.sizeFilter !== 'all') chips.push([tr('chipSize') + ': ' + sizeLabel(state.sizeFilter, tr), () => { state.sizeFilter = 'all'; }]);
  if (state.previewOnly) chips.push([tr('previewOnly'), () => { state.previewOnly = false; }]);
  if (state.search.trim()) chips.push([tr('chipSearch') + ': ' + state.search.trim(), () => { state.search = ''; searchInp.value = ''; }]);
  chipsEl.style.display = chips.length ? 'flex' : 'none';
  for (const [label, clearFn] of chips) {
    const ch = document.createElement('button');
    ch.type = 'button';
    ch.className = 'chip';
    ch.title = tr('chipRemoveTip');
    ch.textContent = label + ' ×';
    ch.addEventListener('click', () => { clearFn(); renderItems(); });
    chipsEl.appendChild(ch);
  }
  return { hasMediaAny, hasOtherAny, stats };
}

function renderItems() {
  updateThemeAttr();
  const cid = convSel.value;
  const { hasMediaAny, hasOtherAny, stats } = updateFilterChrome();
  tabsEl.replaceChildren();
  const counts = stats.kindCounts;
  const defs = [['all', 'tabAll'], ['image', 'tabImage'], ['package', 'tabPackage'], ['code', 'tabCode'], ['doc', 'tabDoc']];
  if (hasMediaAny || counts.media > 0) defs.splice(2, 0, ['media', 'tabMedia']);
  if (hasOtherAny || counts.other > 0) defs.push(['other', 'tabOther']);
  for (const [k, tk] of defs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab';
    b.setAttribute('data-active', state.filter === k ? '1' : '0');
    b.textContent = tr(tk) + ' (' + counts[k] + ')';
    b.addEventListener('click', () => { state.filter = k; renderItems(); });
    tabsEl.appendChild(b);
  }

  grid.replaceChildren();
  const shown = sortItemsList(stats.shown, state.sortMode);
  if (!shown.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    const hasF = activeFilterCount(state, true, true) > 0 && curItems.length > 0;
    e.textContent = hasF ? tr('emptyFiltered') : tr('empty');
    if (hasF) {
      const br = document.createElement('br');
      const rb = document.createElement('button');
      rb.type = 'button';
      rb.className = 'empty-btn';
      rb.textContent = tr('resetAllBtn');
      rb.addEventListener('click', resetAllFilters);
      e.appendChild(br);
      e.appendChild(rb);
    }
    grid.appendChild(e);
    return;
  }
  const imgList = shown.filter(x => x.kind === 'image');
  for (const item of shown) {
    const card = document.createElement('div');
    card.className = 'card';
    if (item.kind === 'image') {
      const wrap = document.createElement('div'); wrap.className = 'thumb-wrap';
      const img = document.createElement('img');
      img.className = 'thumb';
      const q = item.relPath ? ('&rel=' + encodeURIComponent(item.relPath)) : ('&id=' + encodeURIComponent(item.id));
      img.src = CFG.apiBase + '/api/file?cid=' + encodeURIComponent(cid) + q + '&token=' + encodeURIComponent(CFG.token);
      img.alt = item.name;
      img.addEventListener('error', () => {
        const fb = document.createElement('div');
        fb.className = 'img-err';
        const ex = document.createElement('span');
        ex.className = 'ext other';
        ex.textContent = item.ext || 'IMG';
        const tx = document.createElement('span');
        tx.textContent = tr('imgLoadFail');
        fb.appendChild(ex);
        fb.appendChild(tx);
        img.replaceWith(fb);
      });
      wrap.addEventListener('click', () => {
        lbIdx = Math.max(0, imgList.findIndex(x => x.id === item.id));
        lbZoomed = false;
        renderLightbox(imgList);
      });
      const tag = document.createElement('span'); tag.className = 'tag ' + (item.source || ''); tag.textContent = srcLabel(item.source);
      wrap.appendChild(img); wrap.appendChild(tag); card.appendChild(wrap);
    } else {
      const box = document.createElement('div'); box.className = 'fbadge';
      const tag = document.createElement('span'); tag.className = 'tag ' + (item.source || ''); tag.textContent = srcLabel(item.source);
      const ext = document.createElement('span');
      ext.className = 'ext ' + (item.kind || '');
      ext.textContent = item.ext || 'FILE';
      const fld = document.createElement('div'); fld.className = 'folder'; fld.textContent = curFolderLabel(item.folderHint || '');
      box.appendChild(tag); box.appendChild(ext); box.appendChild(fld);
      box.addEventListener('click', () => {
        if (item.kind === 'media') openMediaModal(item);
        else if (item.previewable) void openPreview(item);
        else doReveal(cid, item.id);
      });
      card.appendChild(box);
    }

    const meta = document.createElement('div'); meta.className = 'meta';
    const nm = document.createElement('div'); nm.className = 'name'; nm.title = item.displayPath || item.name; nm.textContent = item.name;
    const sub = document.createElement('div'); sub.className = 'sub';
    const st = document.createElement('span'); st.textContent = fmtTime(item.sortTimeMs || item.mtimeMs, false) || '-';
    const sz = document.createElement('span'); sz.textContent = fmtSize(item.size) || '';
    sub.appendChild(st); sub.appendChild(sz); meta.appendChild(nm); meta.appendChild(sub); card.appendChild(meta);

    const acts = document.createElement('div'); acts.className = 'acts';
    const mkAct = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', fn); return b; };
    acts.appendChild(mkAct(tr('jump'), () => { void doJump(cid, item); }));
    if (item.kind === 'media') acts.appendChild(mkAct(tr('play'), () => { openMediaModal(item); }));
    if (item.previewable) acts.appendChild(mkAct(tr('view'), () => { void openPreview(item); }));
    if (item.displayPath || item.relPath) acts.appendChild(mkAct(tr('path'), () => { void copyText(item.displayPath || item.relPath || item.name, tr('copiedPath')); }));
    acts.appendChild(mkAct(tr('folder'), () => { doReveal(cid, item.id); }));
    card.appendChild(acts);
    grid.appendChild(card);
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModals(); return; }
  if (!document.getElementById('auxModal') && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableTarget(e.target)) {
    e.preventDefault();
    searchInp.focus();
    return;
  }
  if (lbIdx >= 0 && !isEditableTarget(e.target)) {
    const imgList = getFiltered().filter(x => x.kind === 'image');
    if (e.key === 'ArrowLeft' && imgList.length) { lbIdx = (lbIdx - 1 + imgList.length) % imgList.length; renderLightbox(imgList); }
    if (e.key === 'ArrowRight' && imgList.length) { lbIdx = (lbIdx + 1) % imgList.length; renderLightbox(imgList); }
    return;
  }
  const mediaEl = document.querySelector('#auxModal video, #auxModal audio');
  if (mediaEl && !isEditableTarget(e.target)) {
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
});

langBtn.addEventListener('click', () => {
  state.lang = state.lang === 'zh' ? 'en' : 'zh';
  try { localStorage.setItem(LANG_KEY, state.lang); } catch {}
  applyChromeLabels();
  renderConvOptions();
  renderItems();
});
sortBtn.addEventListener('click', () => {
  state.sortMode = flipSortMode(state.sortMode);
  try { localStorage.setItem(SORT_KEY, state.sortMode); } catch {}
  applyChromeLabels();
  renderItems();
});
filterToggle.addEventListener('click', () => {
  state.filtersOpen = !state.filtersOpen;
  try { localStorage.setItem(FILTERS_OPEN_KEY, state.filtersOpen ? '1' : '0'); } catch {}
  updateFilterChrome();
});
resetBtn.addEventListener('click', resetAllFilters);
srcSel.addEventListener('change', () => { state.sourceFilter = srcSel.value; renderItems(); });
extSel.addEventListener('change', () => { state.extFilter = extSel.value; renderItems(); });
folderSel.addEventListener('change', () => { state.folderFilter = folderSel.value; renderItems(); });
timeSel.addEventListener('change', () => { state.timeFilter = timeSel.value; renderItems(); });
sizeSel.addEventListener('change', () => { state.sizeFilter = sizeSel.value; renderItems(); });
sortSel.addEventListener('change', () => {
  state.sortMode = sortSel.value;
  try { localStorage.setItem(SORT_KEY, state.sortMode); } catch {}
  renderItems();
});
pvToggle.addEventListener('click', () => { state.previewOnly = !state.previewOnly; renderItems(); });
copyAllBtn.addEventListener('click', () => {
  const txt = formatPathsText(getFiltered());
  if (!txt) return;
  const n = txt.split('\\n').length;
  void copyText(txt, tr('copiedAllPaths', { n }));
});
searchInp.addEventListener('input', () => { state.search = searchInp.value; renderItems(); });
convSearchInp.addEventListener('input', () => { renderConvOptions(); });
convMoreBtn.addEventListener('click', () => {
  convLimit = Math.min(convLimit + 24, 100);
  void loadConvs();
});
convSel.addEventListener('change', () => { void loadItems(); });
refreshBtn.addEventListener('click', () => { void loadConvs(); });

updateThemeAttr();
applyChromeLabels();
void loadConvs();
})();
</script>
</body>
</html>`;
}

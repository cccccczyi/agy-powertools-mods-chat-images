import { readFileSync } from 'node:fs';

export const PLUGIN_VERSION = JSON.parse(
  readFileSync(new URL('../../../plugin.json', import.meta.url), 'utf8')
).version;

export const LANG_STORAGE_KEY = 'ptmod-ci-lang';
export const FILTERS_OPEN_KEY = 'ptmod-ci-filters-open';
export const SORT_MODE_KEY = 'ptmod-ci-sort-mode';

export const SHARED_I18N = {
  zh: {
    sortTimeDesc: '最新在前',
    sortTimeAsc: '最早在前',
    sortNameAsc: '名称 A-Z',
    sortNameDesc: '名称 Z-A',
    sortSizeDesc: '体积大-小',
    sortSizeAsc: '体积小-大',
    sortTip: '点击切换当前排序方向',
    refresh: '刷新',
    searchPh: '搜索名称/路径/扩展名，支持空格与 -排除…',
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
    statFiltered: '匹配 {shown} / {total}',
    statTotal: '共 {total} 项',
    chipKind: '类型',
    chipSrc: '来源',
    chipExt: '格式',
    chipFolder: '目录',
    chipTime: '时间',
    chipSize: '大小',
    chipSearch: '搜索',
    chipRemoveTip: '移除此筛选',
    tabAll: '全部',
    tabImage: '图片',
    tabMedia: '媒体',
    tabPackage: '安装包',
    tabCode: '代码',
    tabDoc: '文档',
    tabOther: '其他',
    emptyFiltered: '当前筛选条件下无匹配文件。',
    copiedPath: '已复制文件路径',
    copiedText: '已复制源码内容',
    copyAllPaths: '复制全部路径',
    copyAllPathsTip: '复制当前筛选结果的全部文件路径',
    copiedAllPaths: '已复制 {n} 条路径',
    copyFail: '复制失败',
    lbPrev: '上一张',
    lbNext: '下一张',
    pvFilterPh: '在文件内检索关键字…',
    pvMatches: '{n} 处匹配',
    pvNoMatch: '无匹配行',
    pvCopyBody: '复制内容',
    pvCopyPath: '复制路径',
    pvViewTail: '看末尾',
    pvViewHead: '看开头',
    mediaSpeedTip: '播放倍速',
    imgLoadFail: '图片加载失败'
  },
  en: {
    sortTimeDesc: 'Newest',
    sortTimeAsc: 'Oldest',
    sortNameAsc: 'Name A-Z',
    sortNameDesc: 'Name Z-A',
    sortSizeDesc: 'Largest',
    sortSizeAsc: 'Smallest',
    sortTip: 'Click to flip sort direction',
    refresh: 'Refresh',
    searchPh: 'Search name/path/ext (space=AND, -exclude)…',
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
    statFiltered: '{shown} / {total}',
    statTotal: '{total} items',
    chipKind: 'Kind',
    chipSrc: 'Source',
    chipExt: 'Ext',
    chipFolder: 'Folder',
    chipTime: 'Time',
    chipSize: 'Size',
    chipSearch: 'Query',
    chipRemoveTip: 'Remove filter',
    tabAll: 'All',
    tabImage: 'Images',
    tabMedia: 'Media',
    tabPackage: 'Packages',
    tabCode: 'Code',
    tabDoc: 'Docs',
    tabOther: 'Other',
    emptyFiltered: 'No files match the active filters.',
    copiedPath: 'File path copied',
    copiedText: 'Source copied',
    copyAllPaths: 'Copy paths',
    copyAllPathsTip: 'Copy all filtered file paths',
    copiedAllPaths: 'Copied {n} path(s)',
    copyFail: 'Copy failed',
    lbPrev: 'Prev',
    lbNext: 'Next',
    pvFilterPh: 'Filter or find inside file…',
    pvMatches: '{n} match(es)',
    pvNoMatch: 'No matching lines',
    pvCopyBody: 'Copy Text',
    pvCopyPath: 'Copy Path',
    pvViewTail: 'Tail 256 KB',
    pvViewHead: 'Head 256 KB',
    mediaSpeedTip: 'Playback speed',
    imgLoadFail: 'Image failed to load'
  }
};

export function mergeI18n(overrides) {
  return {
    zh: { ...SHARED_I18N.zh, ...(overrides?.zh || {}) },
    en: { ...SHARED_I18N.en, ...(overrides?.en || {}) }
  };
}

function translateKey(dict, lang, key, vars) {
  const table = dict[lang] || dict.zh;
  let s = table[key] || dict.zh[key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.replace('{' + k + '}', String(v));
    }
  }
  return s;
}

function fmtSize(bytes) {
  const n = Number(bytes || 0);
  if (!n) return '';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(2) + ' MB';
}

function fmtTime(ms, withSeconds) {
  if (!ms) return '';
  try {
    const d = new Date(ms);
    const pad = v => String(v).padStart(2, '0');
    const base = pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    return withSeconds ? base + ':' + pad(d.getSeconds()) : base;
  } catch {
    return '';
  }
}

function folderLabel(raw, lang, convRootText) {
  if (!raw) return '';
  if (raw === '会话根目录' && lang === 'en') return convRootText || 'Conv root';
  return raw;
}

function parseSearchQuery(raw) {
  const tokens = String(raw || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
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

function getItemSearchHay(item, lang, convRootText) {
  const key = lang === 'en' ? '_hayEn' : '_hayZh';
  if (typeof item[key] === 'string') return item[key];
  const hay = [
    item.name || '',
    item.ext || '',
    item.folderHint || '',
    folderLabel(item.folderHint || '', lang, convRootText),
    item.relPath || '',
    item.displayPath || ''
  ].join('\n').toLowerCase();
  try {
    Object.defineProperty(item, key, { value: hay, configurable: true });
  } catch {}
  return hay;
}

function itemMatchesSearch(item, parsed, lang, convRootText) {
  if (!parsed.inc.length && !parsed.exc.length) return true;
  const hay = getItemSearchHay(item, lang, convRootText);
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

function computeFacetStats(items, criteria, convRootText) {
  const parsed = parseSearchQuery(criteria.search);
  const nowMs = Date.now();
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  const todayStartMs = d.getTime();
  const shown = [];
  const sourceCounts = new Map();
  const extCounts = new Map();
  const folderCounts = new Map();
  const kindCounts = { all: 0, image: 0, media: 0, package: 0, code: 0, doc: 0, other: 0 };
  let pvCount = 0;

  for (const item of items) {
    if (!itemMatchesSearch(item, parsed, criteria.lang, convRootText)) continue;
    let fails = 0;
    let failKey = '';
    if (criteria.sourceFilter !== 'all' && item.source !== criteria.sourceFilter) { fails += 1; failKey = 'source'; }
    if (criteria.filter !== 'all' && item.kind !== criteria.filter) { fails += 1; failKey = 'kind'; }
    if (fails <= 1 && criteria.extFilter !== 'all' && String(item.ext || '') !== criteria.extFilter) { fails += 1; failKey = 'ext'; }
    if (fails <= 1 && criteria.folderFilter && String(item.folderHint || '') !== criteria.folderFilter) { fails += 1; failKey = 'folder'; }
    if (fails <= 1 && !itemMatchesTime(item, criteria.timeFilter, nowMs, todayStartMs)) { fails += 1; failKey = 'time'; }
    if (fails <= 1 && !itemMatchesSize(item, criteria.sizeFilter)) { fails += 1; failKey = 'size'; }
    if (fails <= 1 && criteria.previewOnly && !item.previewable) { fails += 1; failKey = 'preview'; }
    if (fails > 1) continue;

    if (fails === 0) shown.push(item);
    if (fails === 0 || failKey === 'source') {
      const s = String(item.source || '');
      if (s) sourceCounts.set(s, (sourceCounts.get(s) || 0) + 1);
    }
    if (fails === 0 || failKey === 'ext') {
      const e = String(item.ext || '');
      if (e) extCounts.set(e, (extCounts.get(e) || 0) + 1);
    }
    if (fails === 0 || failKey === 'folder') {
      const f = String(item.folderHint || '');
      if (f) folderCounts.set(f, (folderCounts.get(f) || 0) + 1);
    }
    if (fails === 0 || failKey === 'kind') {
      kindCounts.all += 1;
      if (item.kind in kindCounts) kindCounts[item.kind] += 1;
    }
    if ((fails === 0 || failKey === 'preview') && item.previewable) {
      pvCount += 1;
    }
  }
  return { shown, sourceCounts, extCounts, folderCounts, kindCounts, pvCount };
}

function sortItemsList(list, sortMode) {
  const mode = sortMode || 'time_desc';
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

function activeFilterCount(criteria, includeSearch, includeKind) {
  let n = 0;
  if (includeKind && criteria.filter !== 'all') n += 1;
  if (criteria.sourceFilter !== 'all') n += 1;
  if (criteria.extFilter !== 'all') n += 1;
  if (criteria.folderFilter) n += 1;
  if (criteria.timeFilter !== 'all') n += 1;
  if (criteria.sizeFilter !== 'all') n += 1;
  if (criteria.previewOnly) n += 1;
  if (includeSearch && String(criteria.search || '').trim()) n += 1;
  return n;
}

function flipSortMode(mode) {
  const map = {
    time_desc: 'time_asc',
    time_asc: 'time_desc',
    name_asc: 'name_desc',
    name_desc: 'name_asc',
    size_desc: 'size_asc',
    size_asc: 'size_desc'
  };
  return map[mode] || 'time_desc';
}

function sortLabel(mode, trFn) {
  if (mode === 'time_asc') return trFn('sortTimeAsc');
  if (mode === 'name_asc') return trFn('sortNameAsc');
  if (mode === 'name_desc') return trFn('sortNameDesc');
  if (mode === 'size_desc') return trFn('sortSizeDesc');
  if (mode === 'size_asc') return trFn('sortSizeAsc');
  return trFn('sortTimeDesc');
}

function timeLabel(v, trFn) {
  if (v === 'today') return trFn('timeToday');
  if (v === '24h') return trFn('time24h');
  if (v === '7d') return trFn('time7d');
  if (v === '30d') return trFn('time30d');
  return trFn('timeAll');
}

function sizeLabel(v, trFn) {
  if (v === 'lt10k') return trFn('sizeLt10k');
  if (v === '10k_1m') return trFn('size10k1m');
  if (v === '1m_10m') return trFn('size1m10m');
  if (v === 'gt10m') return trFn('sizeGt10m');
  return trFn('sizeAll');
}

function kindLabel(k, trFn) {
  if (k === 'image') return trFn('tabImage');
  if (k === 'media') return trFn('tabMedia');
  if (k === 'package') return trFn('tabPackage');
  if (k === 'code') return trFn('tabCode');
  if (k === 'doc') return trFn('tabDoc');
  if (k === 'other') return trFn('tabOther');
  return trFn('tabAll');
}

function isEditableTarget(el) {
  if (!el) return false;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName || '')) return true;
  return Boolean(el.isContentEditable || el.closest?.('[contenteditable="true"]'));
}

function populateStaticSelect(sel, opts, curVal) {
  sel.replaceChildren();
  for (const [val, text] of opts) {
    const o = document.createElement('option');
    o.value = val;
    o.textContent = text;
    sel.appendChild(o);
  }
  sel.value = curVal;
}

function populateFacetCounts(sel, allText, counts, labelFn, curVal, allValue) {
  const allVal = allValue === undefined ? 'all' : allValue;
  const entries = [...counts.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
  sel.replaceChildren();
  const allOpt = document.createElement('option');
  allOpt.value = allVal;
  allOpt.textContent = allText;
  sel.appendChild(allOpt);
  if (curVal !== allVal && !counts.has(curVal)) {
    const keepOpt = document.createElement('option');
    keepOpt.value = curVal;
    keepOpt.textContent = labelFn(curVal) + ' (0)';
    sel.appendChild(keepOpt);
  }
  for (const [val, cnt] of entries) {
    const o = document.createElement('option');
    o.value = val;
    o.textContent = labelFn(val) + ' (' + cnt + ')';
    sel.appendChild(o);
  }
  sel.value = curVal;
}

function appendHighlightedText(parent, lineText, queryLow, markClass) {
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
    if (markClass) mark.className = markClass;
    mark.textContent = lineText.slice(idx, idx + queryLow.length);
    parent.appendChild(mark);
    hits += 1;
    pos = idx + queryLow.length;
  }
  return hits;
}

function readBoolStorage(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    if (v === '0') return false;
    if (v === '1') return true;
  } catch {}
  return fallback;
}

function readLangStorage(key) {
  try {
    const v = localStorage.getItem(key);
    if (v === 'zh' || v === 'en') return v;
  } catch {}
  return String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

function readSortStorage(key) {
  const valid = ['time_desc', 'time_asc', 'name_asc', 'name_desc', 'size_desc', 'size_asc'];
  try {
    const v = localStorage.getItem(key);
    if (valid.includes(v)) return v;
  } catch {}
  return 'time_desc';
}

function filterItemsList(items, criteria, skipKey, convRootText) {
  const parsed = skipKey === 'search' ? { inc: [], exc: [] } : parseSearchQuery(criteria.search);
  const nowMs = Date.now();
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  const todayStartMs = d.getTime();
  return items.filter(item => {
    if (skipKey !== 'source' && criteria.sourceFilter !== 'all' && item.source !== criteria.sourceFilter) return false;
    if (skipKey !== 'kind' && criteria.filter !== 'all' && item.kind !== criteria.filter) return false;
    if (skipKey !== 'ext' && criteria.extFilter !== 'all' && String(item.ext || '') !== criteria.extFilter) return false;
    if (skipKey !== 'folder' && criteria.folderFilter && String(item.folderHint || '') !== criteria.folderFilter) return false;
    if (skipKey !== 'time' && !itemMatchesTime(item, criteria.timeFilter, nowMs, todayStartMs)) return false;
    if (skipKey !== 'size' && !itemMatchesSize(item, criteria.sizeFilter)) return false;
    if (skipKey !== 'preview' && criteria.previewOnly && !item.previewable) return false;
    if (!itemMatchesSearch(item, parsed, criteria.lang, convRootText)) return false;
    return true;
  });
}

function formatPathsText(list) {
  const seen = new Set();
  const out = [];
  if (!Array.isArray(list)) return '';
  for (const item of list) {
    const val = String(item?.displayPath || item?.relPath || item?.name || '').trim();
    if (!val || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
  }
  return out.join('\n');
}

const SHARED_RUNTIME_FNS = [
  translateKey,
  fmtSize,
  fmtTime,
  folderLabel,
  parseSearchQuery,
  getItemSearchHay,
  itemMatchesSearch,
  itemMatchesTime,
  itemMatchesSize,
  filterItemsList,
  computeFacetStats,
  sortItemsList,
  activeFilterCount,
  flipSortMode,
  sortLabel,
  timeLabel,
  sizeLabel,
  kindLabel,
  isEditableTarget,
  populateStaticSelect,
  populateFacetCounts,
  appendHighlightedText,
  readBoolStorage,
  readLangStorage,
  readSortStorage,
  formatPathsText
];

export function buildSharedUiScript() {
  return SHARED_RUNTIME_FNS.map(fn => fn.toString()).join('\n');
}

export {
  translateKey,
  fmtSize,
  fmtTime,
  folderLabel,
  parseSearchQuery,
  getItemSearchHay,
  itemMatchesSearch,
  itemMatchesTime,
  itemMatchesSize,
  filterItemsList,
  computeFacetStats,
  sortItemsList,
  activeFilterCount,
  flipSortMode,
  sortLabel,
  timeLabel,
  sizeLabel,
  kindLabel,
  isEditableTarget,
  populateStaticSelect,
  populateFacetCounts,
  appendHighlightedText,
  readBoolStorage,
  readLangStorage,
  readSortStorage,
  formatPathsText
};

// Serialized into the host page by buildInjectScript. Keep host-specific actions
// in the adapter so the same file list can be mounted in another container.
export function createWallView(root, {
  state, pane, drag, tr, icon, fileIcon, fmtTime, fmtSize, folderLabel, sourceLabel, sortLabel,
  timeLabel, sizeLabel, kindLabel, filterItems, activeFilterCount, resetAllFilters,
  change, sortColumn, refresh, close, openImage, openMedia, openText, jump, copy, reveal
}) {
  const node = (tag, name, text) => {
    const el = document.createElement(tag);
    if (name) el.className = 'ptmod-ci-' + name;
    if (text != null) el.textContent = text;
    return el;
  };
  const label = (el, text) => {
    el.title = text;
    el.setAttribute('aria-label', text);
  };
  const button = (name, fn, glyph, text) => {
    const el = node('button', name);
    el.type = 'button';
    if (glyph) el.append(icon(glyph));
    if (text) el.append(text);
    el.addEventListener('click', fn);
    return el;
  };
  const select = (name, field) => {
    const el = node('select', name);
    el.addEventListener('change', () => change(field, el.value));
    return el;
  };
  function options(el, pairs, value) {
    const opts = pairs.map(([key, text]) => {
      const opt = node('option', '', text);
      opt.value = key;
      return opt;
    });
    el.replaceChildren(...opts);
    el.value = value;
  }

  // Keep the controls mounted when the search results or layout change.
  const header = node('div', 'hdr');
  const title = node('div', 'title');
  const heading = node('span', 'title-txt');
  const count = node('span', 'sub');
  count.setAttribute('aria-live', 'polite');
  title.append(icon('wall'), heading, count);
  const views = node('div', 'views');
  views.setAttribute('role', 'group');
  for (const mode of ['grid', 'list']) {
    const btn = button('view', () => change('view', mode), mode);
    btn.dataset.view = mode;
    btn.append(node('span'));
    views.append(btn);
  }
  const density = select('density', 'density');
  const densityBox = node('div', 'picker');
  densityBox.append(icon('density'), density, icon('down'));
  const aux = node('div', 'aux');
  const lang = button('langbtn', () => change('lang', state.lang === 'zh' ? 'en' : 'zh'));
  const reload = button('refbtn', refresh, 'refresh');
  const exit = button('closebtn', close, 'x');
  aux.append(lang, reload);
  if (!pane) aux.append(exit);
  header.append(title, views, densityBox, aux);

  const tabBar = node('div', 'tabs');
  const tabs = new Map();
  for (const kind of ['all', 'image', 'media', 'package', 'code', 'doc', 'other']) {
    const tab = button('tab', () => change('filter', kind));
    tabs.set(kind, tab);
    tabBar.append(tab);
  }
  const reset = button('resetbtn', resetAllFilters);
  tabBar.append(reset);
  const tools = node('div', 'tools');
  const searchBox = node('div', 'search-wrap');
  const search = node('input', 'search');
  search.type = 'search';
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.addEventListener('input', () => change('search', search.value));
  searchBox.append(icon('search'), search, node('kbd', '', '/'));
  const filter = button('ftoggle', () => change('filtersOpen', !state.filtersOpen), 'filter');
  filter.append(node('span'));
  const orderBox = node('div', 'picker');
  const order = select('sortsel', 'sortMode');
  orderBox.append(icon('desc'), order, icon('down'));
  tools.append(searchBox, filter, orderBox);
  const chips = node('div', 'chips');
  const fields = node('div', 'filters');
  const source = select('srcsel', 'sourceFilter');
  const ext = select('extsel', 'extFilter');
  const folder = select('foldersel', 'folderFilter');
  const time = select('timesel', 'timeFilter');
  const size = select('sizesel', 'sizeFilter');
  const only = node('input', 'pvtoggle');
  only.type = 'checkbox';
  only.addEventListener('change', () => change('previewOnly', only.checked));
  const onlyLabel = node('label');
  onlyLabel.append(only, node('span'));
  fields.append(source, ext, folder, time, size, onlyLabel);
  const columns = node('div', 'columns');
  for (const key of ['name', 'source', 'time', 'size', 'actions']) {
    const sortable = ['name', 'time', 'size'].includes(key);
    const cell = sortable ? button('col-' + key, () => sortColumn(key)) : node('span', 'col-' + key);
    if (sortable) cell.dataset.sort = key;
    cell.dataset.label = 'column_' + key;
    columns.append(cell);
  }
  const body = node('div', 'body');
  body.setAttribute('role', 'list');
  const controls = node('div', 'controls');
  controls.append(header);
  const error = node('div', 'error');
  error.setAttribute('role', 'alert');
  if (pane) controls.append(pane.picker);
  controls.append(error, tabBar, tools, chips, fields);
  root.append(controls, columns, body);

  function updateFields() {
    const counted = (key, name, fixedKeys, describe) => {
      const counts = new Map();
      for (const item of filterItems(key)) {
        const value = item[name];
        if (value) counts.set(value, (counts.get(value) || 0) + 1);
      }
      const keys = fixedKeys || [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
      const current = state[key + 'Filter'];
      if (current !== 'all' && !keys.includes(current)) keys.unshift(current);
      return keys.map(k => [k, describe(k) + ' (' + (counts.get(k) || 0) + ')']);
    };
    const sources = ['upload', 'artifact', 'scratch', 'ref'];
    if (state.items.some(x => x.source === 'dom')) sources.push('dom');
    const choices = [
      [source, 'srcAll', state.sourceFilter, counted('source', 'source', sources, sourceLabel)],
      [ext, 'extAll', state.extFilter, counted('ext', 'ext', null, v => v)],
      [folder, 'folderAll', state.folderFilter, counted('folder', 'folderHint', null, folderLabel)],
      [time, 'timeAll', state.timeFilter, ['today', '24h', '7d', '30d'].map(k => [k, timeLabel(k)])],
      [size, 'sizeAll', state.sizeFilter, ['lt10k', '10k_1m', '1m_10m', 'gt10m'].map(k => [k, sizeLabel(k)])]
    ];
    for (const [el, all, value, choicesForField] of choices) {
      label(el, tr(all));
      options(el, [['all', tr(all)], ...choicesForField], value);
    }
    only.checked = state.previewOnly;
    const n = filterItems('preview').filter(item => item.previewable).length;
    onlyLabel.lastChild.textContent = tr('previewOnly') + ' (' + n + ')';
  }

  function updateFilters({ hasMediaAny, hasOtherAny, shownCount }) {
    const active = activeFilterCount() > 0;
    count.textContent = (active ? shownCount + ' / ' : '') + state.items.length;
    reset.hidden = !active;
    reset.textContent = tr('resetFilters');
    const base = filterItems('kind');
    for (const [kind, tab] of tabs) {
      tab.hidden = (kind === 'media' && !hasMediaAny) || (kind === 'other' && !hasOtherAny);
      const num = kind === 'all' ? base.length : base.filter(item => item.kind === kind).length;
      tab.setAttribute('aria-pressed', String(state.filter === kind));
      tab.replaceChildren(kindLabel(kind), node('span', 'num', num));
    }
    if (search.value !== state.search) search.value = state.search;
    search.placeholder = tr('searchPh');
    label(search, tr('searchTip'));
    label(filter, tr('filterTip'));
    filter.lastChild.textContent = tr(state.filtersOpen ? 'filterCollapse' : 'filterBtn');
    filter.setAttribute('aria-expanded', String(state.filtersOpen));
    filter.dataset.active = String(activeFilterCount(false, false) > 0);
    fields.hidden = !state.filtersOpen;
    if (state.filtersOpen) updateFields();

    chips.replaceChildren();
    const addChip = (key, value, caption) => {
      if (state[key] === 'all' || state[key] === false) return;
      const chip = button('chip', () => change(key, key === 'previewOnly' ? false : 'all'));
      chip.append(node('span', 'cut', value), icon('x'));
      label(chip, tr('chipRemoveTip') + ' · ' + (caption ? tr(caption) + ' · ' : '') + value);
      chips.append(chip);
    };
    addChip('sourceFilter', sourceLabel(state.sourceFilter), 'chipSrc');
    addChip('extFilter', state.extFilter, 'chipExt');
    addChip('folderFilter', folderLabel(state.folderFilter), 'chipFolder');
    addChip('timeFilter', timeLabel(state.timeFilter), 'chipTime');
    addChip('sizeFilter', sizeLabel(state.sizeFilter), 'chipSize');
    addChip('previewOnly', tr('previewOnly'));
    chips.hidden = !chips.childElementCount;
  }

  function updateControls(summary) {
    root.dataset.view = state.view;
    root.dataset.density = state.density;
    root.lang = state.lang;
    heading.textContent = tr(pane ? 'paneTitle' : 'drawerTitle');
    error.hidden = !state.expired && !state.loadError && !pane?.failed;
    if (!error.hidden) {
      const message = state.expired ? 'sessionExpired' : state.loadError ? 'resourcesFailed' : 'conversationsFailed';
      error.replaceChildren(
        node('span', '', tr(message)),
        button('retry', refresh, 'refresh', tr(state.expired ? 'reloadPane' : 'retry'))
      );
    }
    label(views, tr('views'));
    for (const btn of views.children) {
      btn.lastChild.textContent = tr(btn.dataset.view);
      label(btn, tr(btn.dataset.view));
      btn.setAttribute('aria-pressed', String(state.view === btn.dataset.view));
    }
    label(density, tr('density'));
    options(density, [['compact', tr('compact')], ['standard', tr('standard')]], state.density);
    lang.textContent = tr('langSwitch');
    label(lang, state.lang === 'zh' ? 'English' : '中文');
    label(reload, tr('refresh'));
    label(exit, tr('close'));
    label(order, tr('sortTip'));
    const modes = ['time_desc', 'time_asc', 'name_asc', 'name_desc', 'size_desc', 'size_asc'];
    options(order, modes.map(mode => [mode, sortLabel(mode)]), state.sortMode);
    orderBox.firstChild.replaceWith(icon(state.sortMode.endsWith('_asc') ? 'asc' : 'desc'));
    columns.hidden = state.view !== 'list';
    for (const cell of columns.children) {
      cell.textContent = tr(cell.dataset.label);
      const sorted = cell.dataset.sort && state.sortMode.startsWith(cell.dataset.sort + '_');
      cell.classList.toggle('ptmod-ci-sorted', !!sorted);
      if (sorted) cell.append(icon(state.sortMode.endsWith('_asc') ? 'arrowup' : 'arrowdown'));
      if (cell.dataset.sort) label(cell, cell.textContent + (sorted ? ' · ' + sortLabel(state.sortMode) : ''));
    }
    updateFilters(summary);
  }

  let menu;
  let trigger;
  function closeMenu(restore = false) {
    if (!menu) return false;
    document.removeEventListener('pointerdown', dismissOutside, true);
    document.removeEventListener('focusin', dismissOutside, true);
    window.removeEventListener('resize', closeMenuOnResize);
    menu.remove();
    menu = null;
    trigger.setAttribute('aria-expanded', 'false');
    if (restore) trigger.focus({ preventScroll: true });
    trigger = null;
    return true;
  }
  function dismissOutside(event) {
    if (!menu.contains(event.target) && !trigger.contains(event.target)) closeMenu();
  }
  function closeMenuOnResize() { closeMenu(); }
  body.addEventListener('scroll', () => closeMenu());
  function toggleMenu(btn, item, actions) {
    const wasOpen = trigger === btn;
    closeMenu();
    if (wasOpen) return;
    trigger = btn;
    btn.setAttribute('aria-expanded', 'true');
    menu = node('div', 'menu');
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', item.name);
    const info = node('div', 'menu-info');
    info.append(node('strong', '', item.name));
    const path = item.displayPath || item.relPath;
    if (path) info.append(node('small', '', path));
    info.append(node('small', '', [sourceLabel(item.source), fmtTime(item.sortTimeMs || item.mtimeMs), fmtSize(item.size)].filter(Boolean).join(' · ')));
    menu.append(info);
    for (const action of actions) {
      menu.append(button('menu-action', () => {
        closeMenu(true);
        action.run();
      }, action.glyph, tr(action.long)));
    }
    menu.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const buttons = [...menu.querySelectorAll('button')];
      const index = buttons.indexOf(document.activeElement);
      buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus();
    });
    root.append(menu);
    const box = root.getBoundingClientRect();
    const anchor = btn.getBoundingClientRect();
    const left = Math.min(anchor.right - box.left - menu.offsetWidth, root.clientWidth - menu.offsetWidth - 6);
    const below = anchor.bottom - box.top + 3;
    menu.style.left = Math.max(6, left) + 'px';
    menu.style.top = Math.max(6, below + menu.offsetHeight + 6 < root.clientHeight
      ? below : anchor.top - box.top - menu.offsetHeight - 5) + 'px';
    menu.querySelector('button').focus({ preventScroll: true });
    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('focusin', dismissOutside, true);
    window.addEventListener('resize', closeMenuOnResize);
  }

  function fileActions(item, path) {
    const locate = { glyph: 'locate', short: 'actJump', long: 'actJumpTip', run: () => jump(item) };
    let preview;
    if (item.kind === 'image') {
      preview = { glyph: 'view', short: 'actView', long: 'actView', run: () => openImage(item) };
    } else if (item.kind === 'media') {
      preview = { glyph: 'play', short: 'actPlay', long: 'actPlay', run: () => openMedia(item) };
    } else if (item.previewable) {
      preview = { glyph: 'view', short: 'actView', long: 'actView', run: () => openText(item) };
    }
    const actions = preview ? [locate, preview] : [locate];
    const folder = { glyph: 'wall', short: 'actFolder', long: 'actFolderTip', run: () => reveal(item) };
    const copyPath = { glyph: 'copy', short: 'actPath', long: 'pvCopyPath', run: () => copy(path, tr('copiedPath')) };
    if (path) actions.push(copyPath, folder);
    const bar = node('div', 'actions');
    if (state.view === 'grid' && state.density === 'standard') {
      for (const action of actions) {
        const btn = button('act', action.run, null, tr(action.short));
        btn.dataset.action = action.glyph;
        label(btn, tr(action.long));
        bar.append(btn);
      }
    } else {
      if (path) {
        const btn = button('copy', copyPath.run, 'copy');
        label(btn, tr('actPathTip'));
        bar.append(btn);
      }
      const btn = button('more', () => toggleMenu(btn, item, actions), 'more');
      label(btn, tr('more'));
      btn.setAttribute('aria-expanded', 'false');
      bar.append(btn);
    }
    // A non-previewable file is only revealed in its containing folder.
    return { bar, primary: preview || (path ? folder : locate) };
  }

  function fileName(name, hint) {
    const el = node('span', 'name');
    const dot = name.lastIndexOf('.');
    // Keep the extension and, for long names, the final identifying characters.
    if (dot > 0 && name.length - dot <= 12) {
      const stem = Array.from(name.slice(0, dot));
      const cut = name.length > 23 ? stem.length - 4 : stem.length;
      el.append(node('span', 'cut', stem.slice(0, cut).join('')),
        node('span', 'suffix', stem.slice(cut).join('') + name.slice(dot)));
    } else {
      el.append(node('span', 'cut', name));
    }
    if (hint) el.append(node('span', 'hint', hint));
    return el;
  }

  // Where filenames collide, expand the parent path only as far as necessary.
  function directoryHints(items) {
    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.name)) groups.set(item.name, []);
      groups.get(item.name).push(item);
    }
    const hints = new Map();
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const dirs = group.map(item => {
        const path = item.displayPath || item.relPath || '';
        const dir = path.split(/[\\/]/).slice(0, -1);
        return dir.length ? dir : [folderLabel(item.folderHint) || sourceLabel(item.source)];
      });
      const depth = Math.max(...dirs.map(dir => dir.length));
      for (let n = 1; n <= depth; n++) {
        const labels = dirs.map(dir => dir.slice(-n).join('/'));
        if (new Set(labels).size < group.length && n < depth) continue;
        group.forEach((item, i) => hints.set(item, labels[i]));
        break;
      }
    }
    return hints;
  }

  function fileCard(item, hint) {
    const list = state.view === 'list';
    const path = item.displayPath || item.relPath || '';
    const folder = folderLabel(item.folderHint) || sourceLabel(item.source);
    const timestamp = fmtTime(item.sortTimeMs || item.mtimeMs);
    const { bar, primary } = fileActions(item, path);
    const card = node('div', 'card');
    card.dataset.id = item.id;
    card.setAttribute('role', 'listitem');

    const open = button('open', primary.run);
    open.title = [path || item.name, timestamp, fmtSize(item.size)].filter(Boolean).join('\n');
    open.setAttribute('aria-label', tr(primary.short) + ' · ' + (path || item.name));
    drag.bind(open, item);
    const visual = node('div', 'visual');
    visual.dataset.kind = item.kind;
    if (item.kind === 'image') {
      const img = node('img', 'thumb');
      img.draggable = false;
      img.loading = 'lazy';
      img.alt = item.name;
      img.src = item.url;
      visual.append(img);
    } else {
      visual.append(fileIcon(item, list));
    }
    card.append(open, visual, fileName(item.name, hint));
    if (!list) {
      const dir = node('div', 'folder');
      const clipped = node('span', 'cut');
      const text = node('bdi', '', folder);
      text.dir = 'ltr';
      clipped.append(text);
      dir.append(icon('wall'), clipped);
      card.append(dir);
    }
    const meta = node('div', 'details');
    const source = node('span', 'source', sourceLabel(item.source));
    source.dataset.source = item.source;
    const date = node('span', 'time');
    if (timestamp) {
      date.append(node('span', 'day', timestamp.slice(0, 6)),
        timestamp.slice(6, !list && state.density === 'standard' ? 14 : 11));
    } else {
      date.textContent = '—';
    }
    const bytes = fmtSize(item.size) || (item.size === 0 && path ? '0 B' : '—');
    meta.append(source, date, node('span', 'size', bytes), bar);
    card.append(meta);
    return card;
  }

  function emptyState() {
    const filtered = activeFilterCount() > 0 && state.items.length > 0;
    let key = filtered ? 'emptyFiltered' : 'empty';
    if (!state.cid) key = !pane ? 'noCid' : pane.picker.disabled ? 'noConversations' : 'selectConversation';
    if (state.loading || (!state.cid && pane?.loading)) key = 'loading';
    if (state.loadError || (!state.cid && pane?.failed)) key = '';
    const empty = node('div', 'empty', key ? tr(key) : '');
    if (key === 'emptyFiltered') empty.append(button('empty-btn', resetAllFilters, null, tr('resetAllBtn')));
    return empty;
  }

  // Keep the file at the top, not its old pixel offset, when row height changes.
  function capturePosition() {
    if (!body.scrollTop) return null;
    const top = body.getBoundingClientRect().top;
    for (const card of body.children) {
      const rect = card.getBoundingClientRect();
      if (rect.bottom > top + 1) return { id: card.dataset.id, offset: rect.top - top };
    }
    return null;
  }

  // If a list item landed in the second grid column, switching right back
  // should restore that item rather than its neighbour.
  let lastLayout;
  function render(summary, reason) {
    closeMenu(true);
    const sameRow = reason === 'layout' && lastLayout?.scrollTop === body.scrollTop;
    const position = sameRow ? lastLayout : reason === 'reset' ? null : capturePosition();
    lastLayout = null;
    const focused = document.activeElement;
    const focusedId = focused?.closest('.ptmod-ci-card')?.dataset.id;
    updateControls(summary);
    if (reason === 'filtersOpen') return;
    const hints = state.view === 'list' ? directoryHints(summary.items) : null;
    const cards = summary.items.map(item => fileCard(item, hints?.get(item)));
    if (!cards.length) {
      body.replaceChildren(emptyState());
      return;
    }
    body.replaceChildren(...cards);
    const anchor = position && cards.find(card => card.dataset.id === position.id);
    if (anchor) {
      const delta = anchor.getBoundingClientRect().top - body.getBoundingClientRect().top;
      const top = body.scrollTop + delta;
      if (reason === 'layout') {
        const gutter = state.view === 'grid' ? 5 : 0;
        body.scrollTop = anchor === cards[0] ? 0 : top - gutter;
        lastLayout = { id: anchor.dataset.id, scrollTop: body.scrollTop };
      } else {
        body.scrollTop = top - position.offset;
      }
    } else {
      body.scrollTop = 0;
    }
    if (focusedId) {
      const card = cards.find(el => el.dataset.id === focusedId);
      const target = Array.from(card?.querySelectorAll('button') || []).find(btn =>
        btn.className === focused.className && btn.dataset.action === focused.dataset.action
      ) || card?.firstElementChild;
      target?.focus({ preventScroll: true });
    }
  }

  return { render, closeMenu };
}

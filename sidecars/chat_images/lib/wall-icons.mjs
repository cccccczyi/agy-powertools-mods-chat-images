// Serialized into the host page, so the factory must not depend on module scope.
export function createWallIcons() {
  function svg(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  }

  const glyphs = {
    wall: 'M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    list: 'M4 5h.8M4 12h.8M4 19h.8M9 5h12M9 12h12M9 19h12',
    density: 'M3 5h18M3 10h18M3 15h18M3 20h18',
    comfort: 'M3 4h18M3 12h18M3 20h18',
    down: 'M6 9l6 6 6-6',
    x: 'M6 6l12 12M18 6 6 18',
    check: 'M5 12l4 4L19 6',
    refresh: 'M20 10a8.2 8.2 0 1 0-.6 6M20 4v6h-6',
    search: 'M17 10.5a6.8 6.8 0 1 1-13.6 0 6.8 6.8 0 1 1 13.6 0M15 15.5l5.5 5.5',
    filter: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0M18 17a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0',
    desc: 'M5 4v16m-3-3 3 3 3-3M11 6h10M11 12h7M11 18h4',
    asc: 'M5 20V4m-3 3 3-3 3 3M11 6h4M11 12h7M11 18h10',
    arrowdown: 'M12 4v16m-6-6 6 6 6-6',
    arrowup: 'M12 20V4m-6 6 6-6 6 6',
    copy: 'M9 8h10q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2V10q0-2 1-2zM4 16q-1 0-1-2V5q0-2 2-2h9q2 0 2 1',
    more: 'M4 12h.01M12 12h.01M20 12h.01',
    locate: 'M9 4H6a2 2 0 0 0-2 2v3M15 4h3q2 0 2 2v3M4 15v3q0 2 2 2h3M15 20h3q2 0 2-2v-3M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    view: 'M2 12C6 3 18 3 22 12 18 21 6 21 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    play: 'M6 3v18l15-9z',
  };

  function icon(name) {
    const el = svg('svg', {
      class: 'ptmod-ci-ico', width: 15, height: 15, viewBox: '0 0 24 24', 'aria-hidden': 'true',
      stroke: 'currentColor', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    });
    el.append(svg('path', { d: glyphs[name], 'stroke-width': name === 'more' ? 3.2 : name === 'list' ? 2 : 1.75 }));
    return el;
  }

  const marks = {
    code: 'M15 19l-5 5 5 5m8-10 5 5-5 5m-3-12-2 14',
    package: 'M17 7h3m-3 6h3m-3 6h3m-5 6h7v7h-7z',
    table: 'M11 17h16v15H11zM11 22h16M11 27h16M17 17v15',
    slides: 'M10 16h18M11 16v12h16V16M19 28v5m-5 0h10',
    pdf: 'M10 31c-1-3 18-11 18-6 0 6-15-10-10-11 5-1-4 21-8 17z',
    doc: 'M11 18h16M11 24h16M11 30h11',
    media: 'M14 16l12 8-12 8z',
  };

  // File types share a palette across both layouts. Keep the color separate
  // from item.kind, which controls filtering and available file actions.
  const formats = new Map();
  function register(extensions, tone, mark) {
    for (const ext of extensions.split(' ')) formats.set(ext, { tone, mark });
  }
  register('DOC DOCX DOCM DOT DOTX DOTM WPS WPT ODT OTT RTF', 'word', 'doc');
  register('XLS XLSX XLSM XLSB XLT XLTX XLTM CSV TSV ET ETT ODS OTS NUMBERS', 'excel', 'table');
  register('PPT PPTX PPTM PPS PPSX PPSM POT POTX POTM DPS DPT ODP OTP', 'powerpoint', 'slides');
  register('PDF', 'pdf', 'pdf');
  register('KEY', 'blue', 'slides');
  register('PAGES', 'orange', 'doc');
  register('ONE ONEPKG ONETOC2', 'purple', 'doc');
  register('MDB ACCDB', 'burgundy', 'table');
  register('MSG EML PST OST', 'blue', 'doc');
  register('PSD PSB EXE MSI MSIX MSIXBUNDLE APPX APPXBUNDLE VSIX', 'blue');
  register('AI', 'orange');
  register('INDD', 'pink');
  register('APK XAPK APKS AAB', 'android');
  register('PY PYW', 'python');
  register('JS JSX MJS CJS JSON JSONC JSON5 JSONL NDJSON', 'gold');
  register('HTML HTM IPYNB', 'orange');
  register('VUE', 'teal');
  register('CS PHP', 'purple');
  register('SQL SQLITE SQLITE3 DB', 'teal', 'table');

  function fileIcon(item, small = false) {
    const ext = String(item.ext || item.name?.split('.').pop() || 'FILE').replace(/^\./, '').toUpperCase();
    const format = formats.get(ext);
    const el = svg('svg', {
      class: 'ptmod-ci-leaf', viewBox: '0 0 38 42', 'aria-hidden': 'true',
      fill: 'currentColor', stroke: 'currentColor',
    });
    if (format) el.setAttribute('data-tone', format.tone);
    el.append(
      svg('path', {
        d: 'M8 2h15l10 10v25a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3z',
        'fill-opacity': .085, 'stroke-width': small ? 2 : 1.45,
      }),
      svg('path', { d: 'M23 2v8q0 2 2 2h8', 'fill-opacity': .16, 'stroke-width': 1.6 }),
    );

    if (small) {
      el.append(svg('path', {
        d: marks[format?.mark] || marks[item.kind] || marks.doc,
        'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none',
      }));
      return el;
    }

    const label = svg('text', {
      x: 18, y: 32, 'text-anchor': 'middle', 'font-family': 'Arial,sans-serif', 'font-weight': 700,
      'font-size': ext.length > 3 ? 9 : 10.5, fill: 'var(--ci-paper)', stroke: 'none',
    });
    // Extensionless names such as Dockerfile can also appear in item.ext.
    const chars = Array.from(ext);
    label.textContent = chars.length > 6 ? chars.slice(0, 4).join('') + '…' : ext;
    if (chars.length > 4) {
      label.setAttribute('textLength', '30');
      label.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
    el.append(
      svg('path', { d: 'M11 10h7m-7 5h12', 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: .72 }),
      svg('rect', { x: 1, y: 21, width: 34, height: 15, rx: 3, stroke: 'none' }),
      label,
    );
    return el;
  }

  return { icon, fileIcon };
}

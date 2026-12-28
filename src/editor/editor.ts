import { h, toast } from '../ui/dom';
import { icon, tb, refreshActive, menuButton, popover, closePop, colorPanel, modal, debounce } from './ui';
import * as O from './ops';
import * as D from './dialogs';
import * as M from './media';
import { SHAPES, shapeUri } from './gen';
import { FONTS, SIZES, LANGS, SPEECH_LANG, MARGINS } from './data';
import { chartUri, type ChartKind } from './gen';
import { TEMPLATES } from '../templates';
import { EXPORTS, exportDoc, download, type ExportKind } from '../exporters';
import { pageDims, fillTokens } from '../io/page';
import { fontStack } from '../io/fonts';
import { countWords, addVersion, versions, delVersion, type DocRec } from '../store';
import { driveInfo, onDrive } from '../drive';

export type Host = {
  doc: DocRec; author: string;
  save(d: DocRec): Promise<void>; saveDrive(): void; driveConnect(): void;
  goHome(): void; newDoc(): void; openFile(): void; duplicate(): void; remove(): void;
  topRight: HTMLElement[];
};
const PX = 37.7953; // CSS pixels per centimetre

export function mountEditor(root: HTMLElement, host: Host) {
  const doc = host.doc;
  let dirtyHtml = false, painter: Record<string, string> | null = null, findOn = false, zoomMode: 'fit' | number = 'fit';
  const body = h('div.sheet', { contenteditable: 'true', spellcheck: true, role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Document text' }) as HTMLElement;
  body.innerHTML = doc.html;
  let saved: Range | null = null;
  const ed: O.Ed = { el: body, comments: doc.comments, author: host.author, focus: () => body.focus({ preventScroll: true }), restore: () => { const cur = getSelection(); if (document.activeElement === body && cur?.rangeCount && body.contains(cur.anchorNode)) return; body.focus({ preventScroll: true }); if (saved) { const s = getSelection()!; s.removeAllRanges(); s.addRange(saved); } }, changed: () => onInput() };

  // ---------- paper ----------
  const hdr = h('div.hf.h'), ftr = h('div.hf.f'), wm = h('div.wm'), pageStyle = h('style');
  const paper = h('div.paper', wm, hdr, body, ftr), ruler = h('div.ruler', { 'aria-label': 'Ruler: drag the blue marks to change the left and right margins' }, h('div.rm.l', { title: 'Left margin' }), h('div.rm.r', { title: 'Right margin' })), wrap = h('div.paperwrap', ruler, paper), scroller = h('div.scroller', wrap);
  // Pagination: push blocks that would straddle a page's bottom margin onto the next page. Done with a
  // generated stylesheet so nothing is written into the document. shortcut: tables and pictures taller than a page just flow across.
  const pgStyle = document.createElement('style'); document.head.append(pgStyle);
  let pgT = 0; const paginate = () => {
    pgStyle.textContent = '';
    const ph = parseFloat(paper.style.getPropertyValue('--ph')); if (!ph) return;
    const cs = getComputedStyle(paper), mt = parseFloat(cs.paddingTop), mb = parseFloat(cs.paddingBottom), room = ph - mt - mb;
    const rules: string[] = []; let shift = 0, prevBreak = false;
    Array.from(body.children).forEach((el, i) => {
      const e = el as HTMLElement; const st = getComputedStyle(e); const mtp = parseFloat(st.marginTop) || 0;
      if (st.display === 'none' || st.position === 'absolute') return;
      let top = e.offsetTop - mtp + shift, h = e.offsetHeight + mtp, push = 0;
      const pageOf = (y: number) => Math.floor(Math.max(0, y) / ph);
      const n = pageOf(top + 1);
      if (prevBreak && top - n * ph > mt + 1) push = (n + 1) * ph + mt - top;
      else if (h <= room && top + h > (n + 1) * ph - mb + 1) push = (n + 1) * ph + mt - top;
      prevBreak = e.classList.contains('pb');
      if (push > 0) { rules.push(`.sheet>:nth-child(${i + 1}){margin-top:${mtp + push}px !important}`); shift += push; }
    });
    pgStyle.textContent = rules.length ? `@media screen{${rules.join('')}}` : '';
    const pages = Math.max(1, Math.ceil((paper.offsetHeight - 2) / ph)); paper.style.minHeight = `${pages * ph}px`;
    // repeat header/footer on every page on screen
    paper.querySelectorAll('.hf.clone').forEach((n) => n.remove());
    const pn = (k: number) => fillTokens(doc.page.footer, doc.title) + (doc.page.pageNumbers ? `   Page ${k}` : '');
    ftr.textContent = pn(pages);
    for (let k = 1; k <= pages; k++) {
      if (k > 1) paper.append(h('div.hf.h.clone', { style: { top: `${(k - 1) * ph + mt / 2 - 6}px` } }, hdr.textContent));
      if (k < pages) paper.append(h('div.hf.f.clone', { style: { bottom: 'auto', top: `${k * ph - mb / 2 - 6}px` } }, pn(k)));
    }
    updateStats();
  };
  const schedulePaginate = () => { clearTimeout(pgT); pgT = window.setTimeout(paginate, 120); };
  const applyPage = () => {
    const p = doc.page, [w, ph] = pageDims(p);
    paper.style.cssText = `--w:${w}cm;--ph:${ph * PX}px;--mt:${p.margin.t}cm;--mr:${p.margin.r}cm;--mb:${p.margin.b}cm;--ml:${p.margin.l}cm;--pg:${p.color};--accent:${p.accent || ''};--hf:${p.headFont ? fontStack(p.headFont) : 'inherit'}`;
    body.style.cssText = `font-family:${fontStack(p.font)};font-size:${p.fontSize}pt;line-height:${p.lineHeight};--gap:${p.paraGap}pt;column-count:${p.cols};`; body.dir = p.rtl ? 'rtl' : 'ltr'; body.lang = p.lang;
    ruler.style.cssText = paper.style.cssText; paper.style.minHeight = ''; schedulePaginate();
    paper.classList.toggle('bordered', p.border); paper.classList.toggle('darkpaper', isDark(p.color));
    wm.textContent = p.watermark; hdr.textContent = fillTokens(p.header, doc.title); ftr.textContent = fillTokens(p.footer, doc.title) + (p.pageNumbers ? '   Page 1' : '');
    const m = p.margin; pageStyle.textContent = `@media print{@page{size:${p.landscape ? 'landscape ' : ''}${p.size === 'Letter' ? 'letter' : p.size === 'Legal' ? 'legal' : p.size === 'Tabloid' ? '11in 17in' : p.size};margin:${m.t}cm ${m.r}cm ${m.b}cm ${m.l}cm;${p.header ? `@top-center{content:"${fillTokens(p.header, doc.title).replace(/["\\]/g, '')}";font:9pt sans-serif;color:#777}` : ''}${p.footer || p.pageNumbers ? `@bottom-center{content:"${fillTokens(p.footer, doc.title).replace(/["\\]/g, '')}${p.pageNumbers ? ' Page " counter(page)' : '"'};font:9pt sans-serif;color:#777}` : ''}}.paper{background:${p.color} !important}}`;
    doZoom();
  };
  const isDark = (c: string) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 90; };
  const doZoom = () => {
    const p = doc.page, w = pageDims(p)[0] * PX; let z = zoomMode === 'fit' ? Math.min(1, (scroller.clientWidth - 24) / w) : zoomMode; z = Math.max(0.3, z || 1);
    (wrap.style as unknown as Record<string, string>).zoom = String(z); zoomLbl.textContent = Math.round(z * 100) + '%';
  };
  const zoomLbl = h('button.zoomlbl', { type: 'button', title: 'Fit page width', onclick: () => { zoomMode = 'fit'; doZoom(); } }, '100%');

  // ---------- state, saving ----------
  const status = h('span.savestate', { role: 'status' }, 'Saved on this device');
  const title = h('input.doctitle', { type: 'text', value: doc.title, 'aria-label': 'Document name', maxLength: 200, oninput: () => { doc.title = title.value || 'Untitled document'; document.title = `${doc.title} - MeeDoc`; save(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } } }) as HTMLInputElement;
  const serialize = () => { const c = body.cloneNode(true) as HTMLElement; c.querySelectorAll('.sel,.selimg').forEach((n) => n.classList.remove('sel', 'selimg')); c.querySelectorAll('img').forEach((i) => { if (!i.getAttribute('class')) i.removeAttribute('class'); }); return c.innerHTML; };
  const commit = async (snapshot = false) => {
    doc.html = serialize(); doc.words = countWords(body.innerText); doc.updated = Date.now(); doc.dirty = true; doc.comments = ed.comments;
    await host.save(doc); dirtyHtml = false; status.textContent = 'Saved on this device'; status.classList.remove('wait');
    if (snapshot) await addVersion(doc); host.saveDrive();
  };
  const save = debounce(() => { void commit(); }, 700);
  const snap = debounce(() => { void addVersion(doc); }, 120_000);
  const stats = debounce(() => updateStats(), 250);
  function onInput() { schedulePaginate(); body.querySelectorAll('p > ul, p > ol, p > table, p > blockquote, p > h1, p > h2, p > h3, p > pre').forEach((n) => { const p = n.parentElement!; if (p.tagName === 'P' && p.parentElement) p.replaceWith(...Array.from(p.childNodes)); }); dirtyHtml = true; status.textContent = 'Saving...'; status.classList.add('wait'); save(); snap(); stats(); renderSide(); }

  // ---------- ribbon ----------
  const act = (cmd: string) => () => { try { return document.queryCommandState(cmd); } catch { return false; } };
  const X = (cmd: string, v?: string) => () => O.exec(ed, cmd, v);
  const fontBtn = h('button.rb.fontbtn', { type: 'button', title: 'Font', onmousedown: (e: Event) => e.preventDefault(), onclick: () => fontMenu() }, h('span', 'Calibri'), icon('chevron', 12)) as HTMLButtonElement;
  const sizeIn = h('input.sizein', { type: 'text', inputMode: 'decimal', value: '11', 'aria-label': 'Font size', list: 'sizes', onfocus: () => { saved = saved; }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); const v = parseFloat(sizeIn.value); if (v >= 1 && v <= 400) O.setSize(ed, v); } }, onchange: () => { const v = parseFloat(sizeIn.value); if (v >= 1 && v <= 400) O.setSize(ed, v); } }) as HTMLInputElement;
  const sizeList = h('datalist', { id: 'sizes' }, ...SIZES.map((s) => h('option', { value: String(s) })));
  const step = (d: number) => () => { const cur = O.currentSizePt(ed) ?? 11; const i = SIZES.findIndex((s) => s >= cur + (d > 0 ? 0.01 : -0.01)); O.setSize(ed, d > 0 ? (SIZES.find((s) => s > cur) ?? cur + 2) : ([...SIZES].reverse().find((s) => s < cur) ?? Math.max(1, cur - 1))); void i; };
  const styleBtn = h('button.rb.stylebtn', { type: 'button', title: 'Paragraph style', onmousedown: (e: Event) => e.preventDefault(), onclick: () => styleMenu() }, h('span', 'Normal'), icon('chevron', 12)) as HTMLButtonElement;
  function styleMenu() {
    const items: [string, string, string][] = [['p', 'Normal text', ''], ['title', 'Title', 'font-size:22px;font-weight:700'], ['subtitle', 'Subtitle', 'font-size:15px;color:#64748b'], ['h1', 'Heading 1', 'font-size:20px;font-weight:700'], ['h2', 'Heading 2', 'font-size:17px;font-weight:700'], ['h3', 'Heading 3', 'font-size:15px;font-weight:700'], ['h4', 'Heading 4', 'font-size:14px;font-weight:700'], ['quote', 'Quote', 'font-style:italic'], ['code', 'Code block', 'font-family:monospace']];
    popover(styleBtn, h('div.menu', ...items.map(([k, l, st]) => h('button.mi', { type: 'button', onclick: () => { closePop(); O.setBlockStyle(ed, k); } }, h('span.milabel', { style: st }, l)))));
  }
  function fontMenu() {
    const q = h('input', { type: 'search', placeholder: 'Find a font', 'aria-label': 'Find a font', style: { margin: '6px' } }) as HTMLInputElement; const list = h('div.menu.fontlist');
    const draw = () => list.replaceChildren(...FONTS.filter((f) => f.toLowerCase().includes(q.value.toLowerCase())).map((f) => h('button.mi', { type: 'button', onclick: () => { closePop(); O.setFont(ed, f); } }, h('span.milabel', { style: { fontFamily: fontStack(f) } }, f))));
    q.oninput = draw; draw(); popover(fontBtn, h('div', q, list)); setTimeout(() => q.focus());
  }
  const colorBtn = (name: string, label: string, apply: (c: string | null) => void, init: string) => {
    const bar = h('i.cbar', { style: { background: init } }); let cur = init;
    const b = tb(name, label, () => apply(cur)); b.append(bar);
    const dd = tb('chevron', label + ' options', () => popover(dd, colorPanel((c) => { closePop(); if (c) { cur = c; bar.style.background = c; } apply(c); }, label))); dd.classList.add('mini');
    return h('span.split', b, dd);
  };
  const lineMenu = menuButton('', 'Line and paragraph spacing', () => [...[1, 1.15, 1.5, 2, 2.5, 3].map((v) => ({ label: `Line spacing ${v}`, run: () => O.setBlockCss(ed, 'lineHeight', String(v)) })), { label: '', sep: true, run: () => undefined }, { label: 'Add space before', run: () => O.setBlockCss(ed, 'marginTop', '12pt') }, { label: 'Add space after', run: () => O.setBlockCss(ed, 'marginBottom', '12pt') }, { label: 'No space between paragraphs', run: () => { O.setBlockCss(ed, 'marginTop', '0'); O.setBlockCss(ed, 'marginBottom', '0'); } }]);
  lineMenu.prepend(icon('count'));
  const caseMenu = menuButton('', 'Change case', () => [{ label: 'UPPERCASE', run: () => O.changeCase(ed, 'upper') }, { label: 'lowercase', run: () => O.changeCase(ed, 'lower') }, { label: 'Title Case', run: () => O.changeCase(ed, 'title') }, { label: 'Sentence case', run: () => O.changeCase(ed, 'sentence') }], 'Aa');
  const grp = (label: string, ...kids: (HTMLElement | null)[]) => h('div.rgroup', h('div.rrow', ...kids.filter(Boolean) as HTMLElement[]), h('div.rlabel', label));

  const paintBtn = tb('wand', 'Copy formatting, then select text to apply it', () => {
    const s = getSelection(); const n = s?.anchorNode; const e = n && (n.nodeType === 1 ? (n as HTMLElement) : n.parentElement); if (!e || !body.contains(e)) return;
    const cs = getComputedStyle(e); painter = { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, color: cs.color, textDecorationLine: cs.textDecorationLine }; paintBtn.classList.add('on'); toast('Now select the text to paint.');
  });
  body.addEventListener('mouseup', () => { if (!painter) return; const r = O.selRange(ed); if (r && !r.collapsed) { document.execCommand('styleWithCSS', false, 'true'); document.execCommand('fontSize', false, '7'); body.querySelectorAll<HTMLElement>('font[size="7"],[style*="xxx-large"]').forEach((n) => { Object.assign(n.style, painter); n.removeAttribute('size'); }); painter = null; paintBtn.classList.remove('on'); onInput(); } });

  const GALLERY: [string, string, string][] = [['p', 'Normal', ''], ['nospace', 'No Spacing', ''], ['h1', 'Heading 1', 'font-size:17px;font-weight:600;color:#1d4ed8'], ['h2', 'Heading 2', 'font-size:14px;font-weight:600;color:#2563eb'], ['title', 'Title', 'font-size:20px;font-weight:700'], ['subtitle', 'Subtitle', 'color:#64748b']];
  const pasteText = async (plain: boolean) => { ed.restore(); try { const items = await navigator.clipboard.read(); for (const it of items) { if (!plain && it.types.includes('text/html')) { O.insertHtml(ed, O.cleanPaste(await (await it.getType('text/html')).text())); return; } if (it.types.includes('text/plain')) { document.execCommand('insertText', false, await (await it.getType('text/plain')).text()); ed.changed(); return; } } } catch { toast('Your browser blocked reading the clipboard. Press Ctrl V instead.', 'err'); } };
  const clipPaste = h('span.pastebtn', tb('paste', 'Paste', () => void pasteText(false), { key: 'Ctrl V', text: 'Paste' }), menuButton('', 'Paste options', () => [{ label: 'Paste with formatting', run: () => void pasteText(false) }, { label: 'Paste as plain text', hint: 'Ctrl Shift V', run: () => void pasteText(true) }]));
  const paintBtn2 = tb('wand', 'Format Painter: copy formatting, then select text to apply it', () => paintBtn.click(), { text: 'Format Painter' });
  const home = h('div.rpanel',
    grp('Clipboard', clipPaste, h('span.stack', tb('cut', 'Cut', () => { ed.restore(); document.execCommand('cut'); ed.changed(); }, { key: 'Ctrl X', text: 'Cut' }), tb('copy', 'Copy', () => { ed.restore(); document.execCommand('copy'); }, { key: 'Ctrl C', text: 'Copy' }), paintBtn2)),
    grp('Styles', h('div.gallery', ...GALLERY.map(([k, l, st]) => h('button.gtile', { type: 'button', title: l, 'aria-label': l, onmousedown: (e: Event) => e.preventDefault(), onclick: () => { O.setBlockStyle(ed, k === 'nospace' ? 'p' : k); if (k === 'nospace') O.blockCss(ed, { marginTop: '0', marginBottom: '0', lineHeight: '1' }); } }, h('span', { style: st }, l))), styleBtn)),
    grp('Font', fontBtn, sizeIn, sizeList, tb('', 'Smaller text', step(-1), { text: 'A-' }), tb('', 'Larger text', step(1), { text: 'A+' }),
      tb('bold', 'Bold', X('bold'), { key: 'Ctrl B', active: act('bold') }), tb('italic', 'Italic', X('italic'), { key: 'Ctrl I', active: act('italic') }), tb('underline', 'Underline', X('underline'), { key: 'Ctrl U', active: act('underline') }), tb('strike', 'Strikethrough', X('strikeThrough'), { key: 'Ctrl Shift X', active: act('strikeThrough') }),
      tb('sub', 'Subscript', X('subscript'), { key: 'Ctrl ,', active: act('subscript') }), tb('sup', 'Superscript', X('superscript'), { key: 'Ctrl .', active: act('superscript') }), caseMenu,
      colorBtn('color', 'Text colour', (c) => O.exec(ed, 'foreColor', c ?? '#000000'), '#e03131'), colorBtn('highlight', 'Highlight', (c) => O.exec(ed, 'hiliteColor', c ?? 'transparent'), '#ffe066'), tb('clear', 'Clear formatting', () => { O.exec(ed, 'removeFormat'); ed.restore(); O.setBlockStyle(ed, 'p'); }, { key: 'Ctrl \\' })),
    grp('Paragraph', tb('ul', 'Bullets', X('insertUnorderedList'), { key: 'Ctrl Shift 8', active: () => !!O.selBlocks(ed)[0]?.closest('ul:not(.cl)') }), tb('ol', 'Numbering', X('insertOrderedList'), { key: 'Ctrl Shift 7', active: () => !!O.selBlocks(ed)[0]?.closest('ol') }), tb('check', 'Checklist', () => O.toggleChecklist(ed), { active: () => !!O.selBlocks(ed)[0]?.closest('ul.cl') }),
      tb('outdent', 'Decrease indent', X('outdent')), tb('indent', 'Increase indent', X('indent')),
      tb('alignL', 'Align left', X('justifyLeft'), { key: 'Ctrl Shift L', active: act('justifyLeft') }), tb('alignC', 'Centre', X('justifyCenter'), { key: 'Ctrl Shift E', active: act('justifyCenter') }), tb('alignR', 'Align right', X('justifyRight'), { key: 'Ctrl Shift R', active: act('justifyRight') }), tb('alignJ', 'Justify', X('justifyFull'), { key: 'Ctrl Shift J', active: act('justifyFull') }), lineMenu,
      tb('rtl', 'Right to left for this paragraph', () => { const b = O.selBlocks(ed)[0]; O.setDirection(ed, b?.dir === 'rtl' ? 'ltr' : 'rtl'); })),
    grp('Editing', h('span.stack', tb('find', 'Find', () => toggleFind(true), { key: 'Ctrl F', text: 'Find' }), tb('replace', 'Replace', () => toggleFind(true), { key: 'Ctrl H', text: 'Replace' }), tb('select', 'Select all', () => { ed.focus(); document.execCommand('selectAll'); }, { key: 'Ctrl A', text: 'Select all' }))));

  const gridPicker = (anchor: HTMLElement) => {
    const lbl = h('div.hint', 'Insert table'); const g = h('div.tgrid');
    const cells: HTMLElement[] = []; for (let r = 0; r < 8; r++) for (let c = 0; c < 10; c++) { const b = h('button.tc', { type: 'button', 'aria-label': `${r + 1} by ${c + 1}`, onmouseenter: () => { lbl.textContent = `${c + 1} columns by ${r + 1} rows`; cells.forEach((x, i) => x.classList.toggle('on', Math.floor(i / 10) <= r && i % 10 <= c)); }, onclick: () => { closePop(); O.insertTable(ed, r + 1, c + 1); } }); cells.push(b); g.append(b); }
    popover(anchor, h('div', lbl, g));
  };
  const tableBtn = tb('table', 'Table', () => gridPicker(tableBtn), { text: 'Table' });
  const insDate = () => O.insertHtml(ed, new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'long', year: 'numeric' }));
  const chartDialog = () => {
    const t = O.curCell(ed)?.closest('table') ?? body.querySelector('table'); if (!t) { toast('Add a table first. Put labels in the first column and numbers in the others.', 'err'); return; }
    let kind: ChartKind = 'column'; const ttl = h('input', { type: 'text', value: 'Chart', maxLength: 80 }) as HTMLInputElement; const prev = h('img.chartprev', { alt: 'Chart preview' }) as HTMLImageElement;
    const data = O.tableToChartData(t as HTMLTableElement); const draw = () => { prev.src = chartUri(kind, data.labels, data.series, ttl.value); };
    const sel = h('select', { onchange: () => { kind = sel.value as ChartKind; draw(); } }, ...(['column', 'bar', 'line', 'pie'] as const).map((k) => h('option', { value: k }, { column: 'Columns', bar: 'Bars', line: 'Line', pie: 'Pie' }[k]))) as HTMLSelectElement; ttl.oninput = draw; draw();
    modal('Chart from table', h('div', h('div.row2', D.field('Type', sel), D.field('Title', ttl)), prev), [{ label: 'Cancel' }, { label: 'Insert chart', primary: true, run: () => { ed.restore(); O.insertHtml(ed, `<img src="${chartUri(kind, data.labels, data.series, ttl.value)}" alt="${ttl.value.replace(/"/g, '')}" width="560" style="max-width: 100%">`); } }]);
  };
  const putShape = (uri: string, name: string, w = 200) => O.insertHtml(ed, `<img src="${uri}" alt="${name}" width="${w}" data-shape="1" style="max-width: 100%">`);
  const insert = h('div.rpanel',
    grp('Tables', tableBtn),
    grp('Illustrations', tb('image', 'Picture', () => D.imageDialog((f) => void O.insertImageFiles(ed, f), (u) => O.insertImageUrl(ed, u)), { text: 'Pictures' }), tb('image', 'Online pictures (free, with credit)', () => M.stockDialog((d, credit, alt) => O.insertHtml(ed, `<p style="text-align: center"><img src="${d}" alt="${alt.replace(/"/g, '')}" width="480" style="max-width: 100%"></p><p class="caption" style="text-align: center">${credit.replace(/[<>&]/g, '')}</p>`)), { text: 'Online pictures' }), tb('shape', 'All shapes', () => D.shapeDialog(putShape), { text: 'Shapes' }), h('span.shapestrip', ...['rect', 'round', 'ellipse', 'triangle', 'star', 'arrow', 'heart', 'bubble', 'hexagon', 'lightning', 'cloud', 'check'].map((id) => h('button.rb.sm', { type: 'button', title: SHAPES.find((x) => x.id === id)!.name, onmousedown: (e: Event) => e.preventDefault(), onclick: () => putShape(shapeUri(id, '#2563eb', '#1e3a8a'), SHAPES.find((x) => x.id === id)!.name) }, h('img', { src: shapeUri(id, '#2563eb', '#1e3a8a'), alt: '', width: 26, height: 18 })))), tb('sparkle', 'Illustrations', () => M.artDialog((u, n) => putShape(u, n, 320)), { text: 'Illustrations' }), tb('star', 'Icons', () => M.iconsDialog((u, n) => putShape(u, n, 64)), { text: 'Icons' }), tb('wand', 'Draw with your finger or mouse', () => M.drawDialog((u) => putShape(u, 'Drawing', 420)), { text: 'Draw' }), tb('chart', 'Chart from a table', chartDialog, { text: 'Chart' })),
    grp('Links', tb('link', 'Link', () => D.linkDialog(getSelection()?.toString() ?? '', (u, t) => O.insertLink(ed, u, t)), { key: 'Ctrl K', text: 'Link' }), tb('comment', 'Comment', () => addCommentFlow(), { key: 'Ctrl Alt M', text: 'Comment' })),
    grp('Blocks', tb('hr', 'Divider line', () => O.insertHtml(ed, '<hr><p><br></p>')), tb('pagebreak', 'Page break', () => O.insertHtml(ed, '<div class="pb" contenteditable="false"></div><p><br></p>')), tb('quote', 'Quote', () => O.setBlockStyle(ed, 'quote')), tb('code', 'Code block', () => O.setBlockStyle(ed, 'code')), tb('callout', 'Callout box', () => O.insertHtml(ed, '<table class="callout" style="width: 100%"><tbody><tr><td style="background-color: #eff6ff; border-left: 4px solid #2563eb"><b>Note</b><br>Type here</td></tr></tbody></table><p><br></p>'))),
    grp('Text', tb('toc', 'Table of contents', () => O.insertToc(ed)), tb('footnote', 'Footnote', () => { const t = h('input', { type: 'text', placeholder: 'Footnote text' }) as HTMLInputElement; modal('Footnote', D.field('Note', t), [{ label: 'Cancel' }, { label: 'Add', primary: true, run: () => { if (!t.value.trim()) return false; O.insertFootnote(ed, t.value.trim()); } }]); }), tb('note', 'List of footnotes here', () => O.insertNotesList(ed)), tb('calendar', 'Today\'s date', insDate), tb('equation', 'Equation', () => D.equationDialog('', (html) => O.insertHtml(ed, html))), tb('omega', 'Symbols', () => D.charDialog('symbol', (s) => O.insertHtml(ed, s))), tb('smile', 'Emoji', () => D.charDialog('emoji', (s) => O.insertHtml(ed, s)))));

  const marginMenu = menuButton('layout', 'Margins', () => Object.entries(MARGINS).map(([k, v]) => ({ label: k, hint: `${v[0]} cm`, run: () => setPage((p) => { [p.margin.t, p.margin.r, p.margin.b, p.margin.l] = v; }) })), 'Margins');
  const sizeMenu = menuButton('note', 'Paper size', () => ['A4', 'A5', 'A3', 'Letter', 'Legal', 'Tabloid'].map((k) => ({ label: k, run: () => setPage((p) => { p.size = k as typeof p.size; }) })), 'Size');
  const colsMenu = menuButton('columns', 'Columns', () => [1, 2, 3].map((n) => ({ label: `${n} column${n > 1 ? 's' : ''}`, run: () => setPage((p) => { p.cols = n; }) })), 'Columns');
  const pcolor = tb('fill', 'Page colour', () => popover(pcolor, colorPanel((c) => { closePop(); setPage((p) => { p.color = c ?? '#ffffff'; }); }, 'Page colour')), { text: 'Page colour' });
  function setPage(f: (p: DocRec['page']) => void) { f(doc.page); applyPage(); onInput(); }
  const layout = h('div.rpanel',
    grp('Page', marginMenu, sizeMenu, tb('layout', 'Landscape or portrait', () => setPage((p) => { p.landscape = !p.landscape; }), { text: 'Rotate' }), colsMenu, tb('', 'All page options', () => D.pageDialog(doc.page, (n) => { doc.page = n; applyPage(); onInput(); }), { text: 'Page setup' })),
    grp('Page background', pcolor, tb('', 'Watermark text', () => { const t = h('input', { type: 'text', value: doc.page.watermark, maxLength: 40, placeholder: 'DRAFT' }) as HTMLInputElement; modal('Watermark', D.field('Text across every page', t), [{ label: 'Cancel' }, { label: 'Apply', primary: true, run: () => setPage((p) => { p.watermark = t.value; }) }]); }, { text: 'Watermark' })),
    grp('Header and footer', tb('', 'Header, footer and page numbers', () => D.headerFooterDialog(doc.page, (hd, ft, n) => setPage((p) => { p.header = hd; p.footer = ft; p.pageNumbers = n; })), { text: 'Header and footer' })),
    grp('Themes', tb('sparkle', 'Document themes', () => D.themeDialog((t) => setPage((p) => { p.font = t.font; p.headFont = t.head; p.accent = t.accent; p.color = t.color; if (t.size) p.fontSize = t.size; })), { text: 'Themes' })),
    grp('Spacing', lineMenu.cloneNode(false) as HTMLElement && tb('', 'Default line spacing and font', () => { const lh = h('input', { type: 'number', step: '0.05', min: '0.8', max: '4', value: String(doc.page.lineHeight) }) as HTMLInputElement, pg = h('input', { type: 'number', min: '0', max: '72', value: String(doc.page.paraGap) }) as HTMLInputElement, fs = h('input', { type: 'number', min: '6', max: '72', value: String(doc.page.fontSize) }) as HTMLInputElement, ff = h('select', ...FONTS.map((f) => h('option', { value: f, selected: f === doc.page.font }, f))) as HTMLSelectElement; modal('Document defaults', h('div', D.field('Font', ff), h('div.row3', D.field('Size (pt)', fs), D.field('Line spacing', lh), D.field('Space after (pt)', pg))), [{ label: 'Cancel' }, { label: 'Apply', primary: true, run: () => setPage((p) => { p.font = ff.value; p.fontSize = +fs.value || 11; p.lineHeight = +lh.value || 1.15; p.paraGap = +pg.value || 0; }) }]); }, { text: 'Defaults' })));

  const suggestBtn = tb('suggest', 'Suggesting: your edits become suggestions to accept or reject', () => { doc.suggest = !doc.suggest; suggestBtn.classList.toggle('on', !!doc.suggest); toast(doc.suggest ? 'Suggesting on. Edits are marked, not final.' : 'Suggesting off.'); setSide(doc.suggest ? 'changes' : side); }, { text: 'Suggesting' });
  suggestBtn.classList.toggle('on', !!doc.suggest);
  const speakBtn = tb('speaker', 'Read aloud (selection or whole document)', () => { O.speakSelection(ed, SPEECH_LANG[doc.page.lang] ?? 'en-IN'); }, { text: 'Read aloud' });
  const micBtn = tb('mic', 'Dictate: speak and it types', () => O.dictate(ed, SPEECH_LANG[doc.page.lang] ?? 'en-IN', (on) => { micBtn.classList.toggle('on', on); micBtn.classList.toggle('rec', on); }), { text: 'Dictate' });
  const spellBtn = tb('spell', 'Spell check', () => { body.spellcheck = !body.spellcheck; spellBtn.classList.toggle('on', body.spellcheck); body.blur(); body.focus(); toast(body.spellcheck ? 'Spell check on.' : 'Spell check off.'); }, { text: 'Spelling' }); spellBtn.classList.add('on');
  const langBtn = menuButton('globe', 'Document language', () => LANGS.map(([c, n]) => ({ label: n, run: () => setPage((p) => { p.lang = c; }) })), 'Language');
  const review = h('div.rpanel',
    grp('Proofing', spellBtn, tb('count', 'Word count', () => D.countDialog(body.innerText, getSelection()?.toString() ?? ''), { text: 'Word count' }), langBtn),
    grp('Comments', tb('comment', 'New comment', () => addCommentFlow(), { text: 'New comment' }), tb('', 'Show comments', () => setSide('comments'), { text: 'Show all' })),
    grp('Tracking', suggestBtn, tb('check', 'Accept all suggestions', () => { O.resolveChanges(ed, true); toast('All suggestions accepted.'); }, { text: 'Accept all' }), tb('x', 'Reject all suggestions', () => { O.resolveChanges(ed, false); toast('All suggestions rejected.'); }, { text: 'Reject all' })),
    grp('Speech', micBtn, speakBtn));
  const view = h('div.rpanel',
    grp('Zoom', tb('zoomIn', 'Zoom in', () => { zoomMode = Math.min(3, (parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1) + 0.1); doZoom(); }, { text: 'Zoom in' }), tb('', 'Zoom out', () => { zoomMode = Math.max(0.3, (parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1) - 0.1); doZoom(); }, { text: 'Zoom out' }), tb('', 'Fit width', () => { zoomMode = 'fit'; doZoom(); }, { text: 'Fit width' })),
    grp('Show', tb('outline', 'Outline of headings', () => setSide('outline'), { text: 'Outline' }), tb('history', 'Version history', () => setSide('history'), { text: 'History' }), tb('comment', 'Comments', () => setSide('comments'), { text: 'Comments' })),
    grp('Focus', tb('focus', 'Focus mode hides everything but the page', () => root.classList.toggle('focus'), { text: 'Focus mode' }), tb('eye', 'Type at the middle of the screen', () => { root.classList.toggle('typewriter'); }, { text: 'Typewriter' })),
    grp('Format', tb('type', 'Font dialog', () => openFont(), { text: 'Font...', key: 'Ctrl D' }), tb('', 'Drop cap on this paragraph', () => { ed.restore(); for (const b of O.selBlocks(ed)) b.classList.toggle('dc'); ed.changed(); }, { text: 'Drop cap' }), tb('paragraph', 'Paragraph dialog', () => openPara(), { text: 'Paragraph...' })), grp('Help', tb('keyboard', 'Keyboard shortcuts', () => D.shortcutsDialog(), { text: 'Shortcuts' })));

  const tbl = h('div.rpanel',
    grp('Rows and columns', tb('rowAbove', 'Insert row above', () => O.tableOp(ed, 'rowAbove'), { text: 'Row above' }), tb('rowBelow', 'Insert row below', () => O.tableOp(ed, 'rowBelow'), { text: 'Row below' }), tb('colLeft', 'Insert column left', () => O.tableOp(ed, 'colLeft'), { text: 'Column left' }), tb('colRight', 'Insert column right', () => O.tableOp(ed, 'colRight'), { text: 'Column right' }),
      tb('trash', 'Delete row', () => O.tableOp(ed, 'delRow'), { text: 'Delete row' }), tb('trash', 'Delete column', () => O.tableOp(ed, 'delCol'), { text: 'Delete column' }), tb('trash', 'Delete table', () => O.tableOp(ed, 'delTable'), { text: 'Delete table' })),
    grp('Cells', tb('merge', 'Merge with the cell on the right', () => O.tableOp(ed, 'mergeRight'), { text: 'Merge right' }), tb('merge', 'Merge with the cell below', () => O.tableOp(ed, 'mergeDown'), { text: 'Merge down' }), tb('split', 'Split merged cell', () => O.tableOp(ed, 'split'), { text: 'Split' }), tb('table', 'Header row on or off', () => O.tableOp(ed, 'header'), { text: 'Header row' })),
    grp('Style', menuButton('table', 'Table style', () => Object.keys(O.TABLE_STYLES).map((k) => ({ label: k[0]!.toUpperCase() + k.slice(1), run: () => O.applyTableStyle(ed, k) })), 'Table style'), (() => { const b = tb('fill', 'Cell shading', () => popover(b, colorPanel((c) => { closePop(); O.cellColor(ed, c); }, 'Cell shading')), { text: 'Shading' }); return b; })()),
    grp('Data', tb('sort', 'Sort A to Z by this column', () => O.sortTable(ed, false), { text: 'Sort A-Z' }), tb('sort', 'Sort Z to A by this column', () => O.sortTable(ed, true), { text: 'Sort Z-A' }), tb('chart', 'Chart from this table', chartDialog, { text: 'Chart' })));

  const takeGroups = (from: HTMLElement, ...labels: string[]) => labels.map((l) => Array.from(from.querySelectorAll<HTMLElement>('.rgroup')).find((g) => g.querySelector('.rlabel')?.textContent === l)).filter(Boolean) as HTMLElement[];
  const design = h('div.rpanel', ...takeGroups(layout, 'Themes', 'Page background', 'Spacing'));
  const references = h('div.rpanel', grp('Table of contents', tb('toc', 'Table of contents', () => O.insertToc(ed), { text: 'Table of contents' }), tb('', 'Update table of contents', () => O.updateToc(ed), { text: 'Update table' })), grp('Footnotes', tb('footnote', 'Footnote', () => O.insertFootnote(ed, 'Footnote'), { key: 'Ctrl Alt F', text: 'Insert footnote' }), tb('note', 'Notes list at the end', () => O.insertNotesList(ed), { text: 'Notes list' })), grp('Links', tb('link', 'Link', () => D.linkDialog(getSelection()?.toString() ?? '', (u, t) => O.insertLink(ed, u, t)), { key: 'Ctrl K', text: 'Link' }), tb('comment', 'Comment', () => addCommentFlow(), { key: 'Ctrl Alt M', text: 'Comment' })));
  const help = h('div.rpanel', grp('Help', tb('keyboard', 'Keyboard shortcuts', () => D.shortcutsDialog(), { key: 'Ctrl /', text: 'Shortcuts' }), tb('sparkle', 'Search every command', () => palette(), { key: 'Ctrl Shift P', text: 'Search commands' })));
  const tabs: [string, string, HTMLElement][] = [['home', 'Home', home], ['insert', 'Insert', insert], ['design', 'Design', design], ['layout', 'Layout', layout], ['references', 'References', references], ['review', 'Review', review], ['view', 'View', view], ['help', 'Help', help], ['table', 'Table', tbl]];
  let tab = 'home';
  const tabBar = h('div.rtabs', { role: 'tablist' }), panels = h('div.rpanels');
  const drawTabs = () => { tabBar.replaceChildren(...tabs.filter(([k]) => k !== 'table' || inTable).map(([k, l]) => h('button.rtab' + (k === tab ? '.on' : '') + (k === 'table' ? '.ctx' : ''), { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onmousedown: (e: Event) => e.preventDefault(), onclick: () => { tab = k; drawTabs(); } }, l))); panels.replaceChildren(tabs.find(([k]) => k === tab)![2]); refreshActive(panels); };
  let inTable = false;

  // ---------- header bar (file menu etc.) ----------
  const fileMenu = menuButton('open', 'File', () => [
    { label: 'New document', icon: 'plus', run: () => void commit().then(host.newDoc) }, { label: 'Open or import a file...', icon: 'upload', run: host.openFile }, { label: '', sep: true, run: () => undefined },
    { label: 'Save a copy to this device (.meedoc)', icon: 'download', hint: 'Ctrl S', run: () => void saveNow() }, { label: 'Save to Google Drive', icon: 'cloud', run: host.driveConnect },
    { label: 'Download as', icon: 'download', run: () => exportMenu() }, { label: 'Print or save as PDF', icon: 'print', hint: 'Ctrl P', run: () => window.print() },
    { label: 'Copy with formatting (paste into Google Docs or Word)', icon: 'copy', run: () => void copyRich() }, { label: 'Make a copy', icon: 'copy', run: () => void commit().then(host.duplicate) }, { label: '', sep: true, run: () => undefined },
    { label: 'Version history', icon: 'history', run: () => setSide('history') }, { label: 'Document properties', icon: 'info', run: () => D.propsDialog(doc, (t, l, r) => { doc.title = t; title.value = t; doc.page.lang = l; doc.page.rtl = r; applyPage(); onInput(); }) }, { label: 'Delete document', icon: 'trash', run: host.remove },
  ], 'File');
  async function saveNow() { await commit(true); const r = await exportDoc(doc, 'meedoc'); if (r) download(r.blob, r.name); toast('Saved. The .meedoc file is in your downloads.'); }
  function exportMenu() {
    modal('Download as', h('div.explist', ...EXPORTS.map((x) => h('button.exitem', { type: 'button', onclick: async () => { if (x.kind === 'pdf') { window.print(); return; } try { await commit(); const r = await exportDoc(doc, x.kind as ExportKind, host.author); if (!r) { toast('There is no table in this document to export.', 'err'); return; } download(r.blob, r.name); toast(`${r.name} is downloading.`); } catch (e) { toast((e as Error).message || 'Could not create that file.', 'err'); } } }, h('b', x.label), h('small', x.hint)))), [{ label: 'Close', primary: true }]);
  }
  async function copyRich() {
    const html = serialize(); const text = body.innerText;
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); toast('Copied. Paste it into Google Docs or Word.'); } catch { body.focus(); document.execCommand('selectAll'); document.execCommand('copy'); toast('Copied.'); }
  }
  const driveChip = h('button.drivechip', { type: 'button', onclick: () => host.driveConnect() });
  const paintDrive = () => { const i = driveInfo(); const m: Record<string, [string, string]> = { off: ['cloud', 'Save to Drive'], ready: ['cloud', 'Drive on'], syncing: ['cloud', 'Saving to Drive...'], expired: ['cloud', 'Reconnect Drive'], error: ['cloud', 'Drive problem'] }; driveChip.className = 'drivechip ' + i.status; driveChip.title = i.note || 'Backs this document up to a private MeeDoc folder in your Google Drive. Only MeeDoc can read it.'; driveChip.replaceChildren(icon(m[i.status]![0], 16), h('span', m[i.status]![1])); };
  const offDrive = onDrive(paintDrive); paintDrive();
  const findBtn = tb('find', 'Find and replace', () => toggleFind(), { key: 'Ctrl F' }); void findBtn;
  const commentsBtn = h('button.btn.sm.ghost.topbtn', { type: 'button', onclick: () => setSide('comments') }, icon('comment', 16), h('span', 'Comments')) as HTMLButtonElement;
  const setMode = (m: 'edit' | 'suggest' | 'view') => { doc.suggest = m === 'suggest'; body.contentEditable = m === 'view' ? 'false' : 'true'; suggestBtn.classList.toggle('on', m === 'suggest'); modeLbl.textContent = { edit: 'Editing', suggest: 'Suggesting', view: 'Viewing' }[m]; if (m === 'suggest') setSide('changes'); };
  const modeLbl = h('span', doc.suggest ? 'Suggesting' : 'Editing');
  const modeBtn = h('button.btn.sm.ghost.topbtn', { type: 'button', 'aria-label': 'Editing mode', onclick: () => popover(modeBtn, h('div.menu', ...([['edit', 'Editing', 'Make changes directly'], ['suggest', 'Suggesting', 'Changes are marked to accept or reject'], ['view', 'Viewing', 'Read without changing anything']] as const).map(([k, l, d]) => h('button.mi', { type: 'button', onclick: () => { closePop(); setMode(k); } }, h('span.milabel', h('b', l), h('small', { style: { display: 'block', opacity: '.7' } }, d)))))) }, icon('suggest', 16), modeLbl, icon('chevron', 12)) as HTMLButtonElement;
  const shareBtn = h('button.btn.sm.topbtn.share', { type: 'button', onclick: () => popover(shareBtn, h('div.menu', h('button.mi', { type: 'button', onclick: () => { closePop(); exportMenu(); } }, 'Download as...'), h('button.mi', { type: 'button', onclick: () => { closePop(); void copyRich(); } }, 'Copy with formatting'), h('button.mi', { type: 'button', onclick: () => { closePop(); window.print(); } }, 'Print or save as PDF'), h('button.mi', { type: 'button', onclick: () => { closePop(); host.driveConnect(); } }, 'Save to Google Drive'))) }, icon('upload', 16), h('span', 'Share'), icon('chevron', 12)) as HTMLButtonElement;
  const top = h('header.edtop', h('button.ib.homebtn', { type: 'button', title: 'All documents', 'aria-label': 'All documents', onclick: () => void commit().then(host.goHome) }, h('img', { src: '/logo.svg', alt: '', width: 28, height: 28 })), h('div.titlewrap', title, h('div.menus', fileMenu, status)), h('div.quick', tb('undo', 'Undo', X('undo'), { key: 'Ctrl Z' }), tb('redo', 'Redo', X('redo'), { key: 'Ctrl Y' }), tb('print', 'Print', () => window.print(), { key: 'Ctrl P' })), h('span.sp'), commentsBtn, modeBtn, shareBtn, driveChip, ...host.topRight);

  // ---------- sidebar ----------
  type Side = 'none' | 'outline' | 'comments' | 'changes' | 'history'; let side: Side = 'none';
  const sideBox = h('aside.side', { hidden: true, 'aria-label': 'Side panel' });
  function setSide(s: Side) { side = side === s && s !== 'changes' ? 'none' : s; sideBox.hidden = side === 'none'; root.classList.toggle('hasside', side !== 'none'); renderSide(); setTimeout(doZoom, 30); }
  function renderSide() {
    if (side === 'none') return;
    const head = h('div.sidehead', h('div.sidetabs', ...([['outline', 'Outline'], ['comments', 'Comments'], ['changes', 'Changes'], ['history', 'History']] as const).map(([k, l]) => h('button.sidetab' + (k === side ? '.on' : ''), { type: 'button', onclick: () => { side = k; renderSide(); } }, l))), h('button.ib', { type: 'button', 'aria-label': 'Close panel', onclick: () => setSide(side) }, icon('x')));
    const content = h('div.sidebody');
    if (side === 'outline') {
      const hs = Array.from(body.querySelectorAll<HTMLElement>('h1,h2,h3,h4,[data-t="title"]'));
      content.append(...(hs.length ? hs.map((x) => h('button.olitem.l' + (x.dataset.t ? '1' : x.tagName[1]), { type: 'button', onclick: () => x.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, x.textContent?.trim() || '(empty heading)')) : [h('p.hint', 'Headings you add show here. Click one to jump to it.')]));
    } else if (side === 'comments') {
      const list = ed.comments.filter((c) => body.querySelector(`.cm[data-id="${c.id}"]`));
      content.append(h('button.btn.sm', { type: 'button', onclick: () => addCommentFlow() }, 'New comment on selection'), ...(list.length ? list.map((c) => h('div.cmcard' + (c.resolved ? '.done' : ''), { id: 'cm-' + c.id, onclick: () => body.querySelector(`.cm[data-id="${c.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) },
        h('div.cmq', `"${c.quote ?? ''}"`), h('div.cmt', c.text), h('div.cmm', `${c.by} · ${new Date(c.at).toLocaleString()}`),
        ...(c.replies ?? []).map((r) => h('div.cmreply', h('b', r.by), ' ', r.text)),
        h('div.cmact', h('button.lnk', { type: 'button', onclick: (e: Event) => { e.stopPropagation(); const t = prompt('Reply'); if (t?.trim()) { (c.replies ??= []).push({ text: t.trim(), by: host.author, at: Date.now() }); onInput(); } } }, 'Reply'), h('button.lnk', { type: 'button', onclick: (e: Event) => { e.stopPropagation(); c.resolved = !c.resolved; onInput(); } }, c.resolved ? 'Reopen' : 'Resolve'), h('button.lnk.danger', { type: 'button', onclick: (e: Event) => { e.stopPropagation(); O.removeComment(ed, c.id); } }, 'Delete')))) : [h('p.hint', 'Select words and choose New comment. Notes appear here for you and your readers.')]));
    } else if (side === 'changes') {
      const ch = Array.from(body.querySelectorAll<HTMLElement>('ins[data-by], del[data-by]'));
      content.append(h('div.sidehint', doc.suggest ? 'Suggesting is on.' : 'Suggesting is off.'), ...(ch.length ? [h('div.cmact', h('button.btn.sm', { type: 'button', onclick: () => O.resolveChanges(ed, true) }, 'Accept all'), h('button.btn.ghost.sm', { type: 'button', onclick: () => O.resolveChanges(ed, false) }, 'Reject all')), ...ch.map((c) => h('div.cmcard', h('div.cmq', c.tagName === 'INS' ? 'Added' : 'Removed'), h('div.cmt' + (c.tagName === 'DEL' ? '.struck' : ''), (c.textContent ?? '').slice(0, 160)), h('div.cmm', c.dataset.by ?? ''), h('div.cmact', h('button.lnk', { type: 'button', onclick: () => O.resolveChanges(ed, true, c) }, 'Accept'), h('button.lnk', { type: 'button', onclick: () => O.resolveChanges(ed, false, c) }, 'Reject'))))] : [h('p.hint', 'Turn on Suggesting in Review. Your edits are marked so you can accept or reject each one.')]));
    } else {
      content.append(h('button.btn.sm', { type: 'button', onclick: async () => { const n = prompt('Name this version', 'Version ' + new Date().toLocaleString()); if (n) { await commit(); await addVersion(doc, n); renderSide(); toast('Version saved.'); } } }, 'Save this version'), h('p.hint', 'Loading...'));
      void versions(doc.id).then((vs) => { content.querySelector('.hint')?.remove(); content.append(...(vs.length ? vs.map((v) => h('div.cmcard', h('div.cmt', v.label || 'Automatic version'), h('div.cmm', `${new Date(v.at).toLocaleString()} · ${v.words} words`), h('div.cmact', h('button.lnk', { type: 'button', onclick: () => { if (confirm('Go back to this version? Your current text is kept in history first.')) void (async () => { await addVersion(doc, 'Before restore'); body.innerHTML = v.html; onInput(); toast('Version restored.'); })(); } }, 'Restore'), h('button.lnk.danger', { type: 'button', onclick: async () => { await delVersion(v.id); renderSide(); } }, 'Delete')))) : [h('p.hint', 'Versions are saved automatically as you work.')])); });
    }
    sideBox.replaceChildren(head, content);
  }
  function addCommentFlow() {
    const r = O.selRange(ed) ?? saved; if (!r || r.collapsed) { toast('Select the words you want to comment on.', 'err'); return; }
    const t = h('textarea', { rows: 3, placeholder: 'Write your comment' }) as HTMLTextAreaElement;
    modal('New comment', D.field('Comment', t), [{ label: 'Cancel' }, { label: 'Add', primary: true, run: () => { if (!t.value.trim()) return false; if (O.addComment(ed, t.value.trim())) { side = 'none'; setSide('comments'); } } }]);
  }

  // ---------- find ----------
  const q = h('input', { type: 'search', placeholder: 'Find', 'aria-label': 'Find' }) as HTMLInputElement, rep = h('input', { type: 'text', placeholder: 'Replace with', 'aria-label': 'Replace with' }) as HTMLInputElement;
  const fo = { cs: false, word: false, re: false }; let hits: Range[] = [], cur = 0;
  const count = h('span.fcount', '0');
  const chip = (l: string, k: keyof typeof fo, title: string) => { const b = h('button.chip', { type: 'button', title, 'aria-pressed': 'false', onclick: () => { fo[k] = !fo[k]; b.classList.toggle('on', fo[k]); b.setAttribute('aria-pressed', String(fo[k])); run(); } }, l); return b; };
  const highlight = () => { const C = (window as unknown as { CSS: { highlights?: Map<string, unknown> } }).CSS; const HL = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight; if (!C.highlights || !HL) return; C.highlights.delete('find'); C.highlights.delete('findcur'); if (hits.length) { C.highlights.set('find', new HL(...hits)); if (hits[cur]) C.highlights.set('findcur', new HL(hits[cur]!)); } };
  const go = (d: number) => { if (!hits.length) return; cur = (cur + d + hits.length) % hits.length; highlight(); count.textContent = `${cur + 1} of ${hits.length}`; (hits[cur]!.startContainer.parentElement)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  const run = () => { hits = O.findAll(body, { q: q.value, ...fo }); cur = 0; count.textContent = hits.length ? `1 of ${hits.length}` : q.value ? 'None' : ''; highlight(); if (hits.length) hits[0]!.startContainer.parentElement?.scrollIntoView({ block: 'center' }); };
  const replaceOne = () => { if (!hits[cur]) return; const r = hits[cur]!; const s = getSelection()!; s.removeAllRanges(); s.addRange(r); body.focus(); document.execCommand('insertText', false, rep.value); onInput(); run(); };
  const replaceAll = () => { const all = O.findAll(body, { q: q.value, ...fo }); if (!all.length) return; body.focus(); for (let i = all.length - 1; i >= 0; i--) { const s = getSelection()!; s.removeAllRanges(); s.addRange(all[i]!); document.execCommand('insertText', false, rep.value); } onInput(); run(); toast(`Replaced ${all.length}.`); };
  const findBar = h('div.findbar', { hidden: true, role: 'search' }, q, rep, chip('Aa', 'cs', 'Match case'), chip('Word', 'word', 'Whole word'), chip('.*', 're', 'Regular expression'), count, h('button.ib', { type: 'button', 'aria-label': 'Previous', onclick: () => go(-1) }, icon('chevron', 16)), h('button.ib.flip', { type: 'button', 'aria-label': 'Next', onclick: () => go(1) }, icon('chevron', 16)), h('button.btn.sm.ghost', { type: 'button', onclick: replaceOne }, 'Replace'), h('button.btn.sm', { type: 'button', onclick: replaceAll }, 'Replace all'), h('button.ib', { type: 'button', 'aria-label': 'Close find', onclick: () => toggleFind(false) }, icon('x')));
  q.oninput = run; q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') toggleFind(false); };
  function toggleFind(on = !findOn) { findOn = on; findBar.hidden = !on; if (on) { const s = getSelection()?.toString(); if (s && s.length < 80) q.value = s; q.focus(); q.select(); run(); } else { hits = []; highlight(); ed.focus(); } }

  // ---------- status bar ----------
  const sWords = h('span'), sPage = h('span'), sRead = h('span');
  const updateStats = () => { const t = body.innerText, w = countWords(t); const sel = getSelection()?.toString() ?? ''; sWords.textContent = sel ? `${countWords(sel)} of ${w} words` : `${w} words`; const ph = parseFloat(paper.style.getPropertyValue('--ph')) || 1000; const pages = Math.max(1, Math.ceil((paper.offsetHeight - 2) / ph)); sPage.textContent = `${pages} page${pages > 1 ? 's' : ''}`; sRead.textContent = `${Math.max(1, Math.round(w / 220))} min read`; };
  const bar = h('footer.status', sWords, sPage, sRead, h('span.sp'), h('button.ib', { type: 'button', 'aria-label': 'Zoom out', onclick: () => { zoomMode = Math.max(0.3, (parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1) - 0.1); doZoom(); } }, '-'), zoomLbl, h('button.ib', { type: 'button', 'aria-label': 'Zoom in', onclick: () => { zoomMode = Math.min(3, (parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1) + 0.1); doZoom(); } }, '+'));

  // ---------- selection and keys ----------
  const slash = h('div.slash', { hidden: true, role: 'listbox' }); let slashItems: { label: string; hint: string; run: () => void }[] = [], slashI = 0, slashRange: Range | null = null;
  const SLASH = (): typeof slashItems => [
    { label: 'Heading 1', hint: 'Big section title', run: () => O.setBlockStyle(ed, 'h1') }, { label: 'Heading 2', hint: 'Medium title', run: () => O.setBlockStyle(ed, 'h2') }, { label: 'Heading 3', hint: 'Small title', run: () => O.setBlockStyle(ed, 'h3') },
    { label: 'Bulleted list', hint: '- item', run: () => O.exec(ed, 'insertUnorderedList') }, { label: 'Numbered list', hint: '1. item', run: () => O.exec(ed, 'insertOrderedList') }, { label: 'Checklist', hint: 'Tick things off', run: () => O.toggleChecklist(ed) },
    { label: 'Table', hint: '3 by 3', run: () => O.insertTable(ed, 3, 3) }, { label: 'Picture', hint: 'From your device', run: () => D.imageDialog((f) => void O.insertImageFiles(ed, f), (u) => O.insertImageUrl(ed, u)) },
    { label: 'Quote', hint: 'Pull quote', run: () => O.setBlockStyle(ed, 'quote') }, { label: 'Code block', hint: 'Monospace', run: () => O.setBlockStyle(ed, 'code') }, { label: 'Divider', hint: 'Horizontal line', run: () => O.insertHtml(ed, '<hr><p><br></p>') },
    { label: 'Callout', hint: 'Highlighted note', run: () => O.insertHtml(ed, '<table class="callout" style="width: 100%"><tbody><tr><td style="background-color: #fff9db; border-left: 4px solid #f59f00"><b>Tip</b><br>Type here</td></tr></tbody></table><p><br></p>') },
    { label: 'Page break', hint: 'Start a new page', run: () => O.insertHtml(ed, '<div class="pb" contenteditable="false"></div><p><br></p>') }, { label: 'Table of contents', hint: 'From your headings', run: () => O.insertToc(ed) },
    { label: 'Equation', hint: 'x^2, fractions', run: () => D.equationDialog('', (html) => O.insertHtml(ed, html)) }, { label: 'Emoji', hint: 'Pick one', run: () => D.charDialog('emoji', (s) => O.insertHtml(ed, s)) }, { label: "Today's date", hint: '', run: insDate },
  ];
  const slashOpen = (r: Range, filter: string) => {
    slashItems = SLASH().filter((i) => i.label.toLowerCase().includes(filter.toLowerCase())); if (!slashItems.length) { slashClose(); return; }
    slashI = Math.min(slashI, slashItems.length - 1); slashRange = r;
    slash.replaceChildren(...slashItems.map((it, i) => h('button.sitem' + (i === slashI ? '.on' : ''), { type: 'button', role: 'option', onmousedown: (e: Event) => { e.preventDefault(); slashPick(i); } }, h('b', it.label), h('small', it.hint))));
    const rc = r.getBoundingClientRect(); const box = root.getBoundingClientRect(); slash.hidden = false;
    slash.style.left = Math.max(8, Math.min(rc.left - box.left, box.width - 260)) + 'px'; slash.style.top = Math.min(rc.bottom - box.top + 6, box.height - 280) + 'px';
  };
  const slashClose = () => { slash.hidden = true; slashRange = null; slashI = 0; };
  const slashPick = (i: number) => { const it = slashItems[i]; if (!it) return; const s = getSelection(); if (s?.rangeCount && slashRange) { const r = s.getRangeAt(0); const tn = r.startContainer; if (tn.nodeType === 3) { const t = tn.textContent!.slice(0, r.startOffset); const m = /\/[\w ]*$/.exec(t); if (m) { const rr = document.createRange(); rr.setStart(tn, r.startOffset - m[0].length); rr.setEnd(tn, r.startOffset); rr.deleteContents(); const bk = O.selBlocks(ed)[0] ?? (tn.parentElement as HTMLElement); if (bk && !bk.textContent && !bk.querySelector('br,img')) bk.innerHTML = '<br>'; if (bk) { const c = document.createRange(); c.setStart(bk.firstChild && bk.firstChild.nodeType === 3 ? bk.firstChild : bk, 0); c.collapse(true); s.removeAllRanges(); s.addRange(c); } } } } slashClose(); it.run(); };
  const slashCheck = () => { const s = getSelection(); if (!s?.rangeCount || !s.isCollapsed) { slashClose(); return; } const r = s.getRangeAt(0), tn = r.startContainer; if (tn.nodeType !== 3) { slashClose(); return; } const t = tn.textContent!.slice(0, r.startOffset); const m = /(^|\s)\/([\w ]{0,14})$/.exec(t); if (!m || /\s\s/.test(m[2]!)) { slashClose(); return; } slashOpen(r, m[2]!.trim()); };

  const md = (e: InputEvent) => {
    if (e.inputType !== 'insertText' || e.data !== ' ') return;
    const s = getSelection(); if (!s?.rangeCount || !s.isCollapsed) return; const r = s.getRangeAt(0); const tn = r.startContainer; if (tn.nodeType !== 3) return;
    const blk = O.selBlocks(ed)[0]; if (!blk || blk.tagName === 'LI' || blk.tagName === 'PRE' || blk.tagName.startsWith('H')) return;
    const t = tn.textContent!.slice(0, r.startOffset); if (blk.textContent!.slice(0, t.length) !== t) return; // only at the very start of the block
    const clear = () => { const rr = document.createRange(); rr.setStart(blk, 0); rr.setEnd(tn, r.startOffset); rr.deleteContents(); if (!blk.textContent) blk.innerHTML = '<br>'; const c = document.createRange(); c.setStart(blk, 0); c.collapse(true); s.removeAllRanges(); s.addRange(c); };
    const map: [RegExp, () => void][] = [[/^#{1,4}[\s\u00a0]$/, () => { const n = t.trim().length; clear(); O.setBlockStyle(ed, 'h' + n); }], [/^[-*\u2022][\s\u00a0]$/, () => { clear(); O.exec(ed, 'insertUnorderedList'); }], [/^1[.)][\s\u00a0]$/, () => { clear(); O.exec(ed, 'insertOrderedList'); }], [/^\[\][\s\u00a0]$/, () => { clear(); O.toggleChecklist(ed); }], [/^>[\s\u00a0]$/, () => { clear(); O.setBlockStyle(ed, 'quote'); }]];
    for (const [rx, f] of map) if (rx.test(t)) { f(); return; }
  };
  const autoLink = () => { const s = getSelection(); if (!s?.rangeCount || !s.isCollapsed) return; const r = s.getRangeAt(0), tn = r.startContainer; if (tn.nodeType !== 3 || (tn.parentElement?.closest('a'))) return; const t = tn.textContent!.slice(0, r.startOffset - 1); const m = /(https?:\/\/[^\s]+|www\.[^\s]+\.[a-z]{2,}[^\s]*)$/i.exec(t); if (!m) return; const rr = document.createRange(); rr.setStart(tn, t.length - m[0].length); rr.setEnd(tn, t.length); s.removeAllRanges(); s.addRange(rr); document.execCommand('createLink', false, m[0].startsWith('www') ? 'https://' + m[0] : m[0]); const a = s.anchorNode?.parentElement?.closest('a'); a?.setAttribute('target', '_blank'); const nr = document.createRange(); nr.setStart(tn.parentNode === a ? a!.nextSibling ?? body : tn, 0); s.removeAllRanges(); const end = document.createRange(); end.selectNodeContents(body); end.collapse(false); };
  void autoLink;

  body.addEventListener('beforeinput', (e) => { if (doc.suggest && O.suggestInput(ed, e as InputEvent)) { renderSide(); } });
  body.addEventListener('input', (e) => { md(e as InputEvent); onInput(); slashCheck(); });
  body.addEventListener('keydown', (e) => {
    if (!slash.hidden) { if (e.key === 'ArrowDown') { e.preventDefault(); slashI = (slashI + 1) % slashItems.length; slashOpen(slashRange!, ''); slashCheck(); return; } if (e.key === 'ArrowUp') { e.preventDefault(); slashI = (slashI - 1 + slashItems.length) % slashItems.length; slashCheck(); return; } if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); slashPick(slashI); return; } if (e.key === 'Escape') { slashClose(); return; } }
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Tab') { const c = O.curCell(ed); if (c) { e.preventDefault(); const cells = Array.from(c.closest('table')!.querySelectorAll<HTMLTableCellElement>('td,th')); const i = cells.indexOf(c) + (e.shiftKey ? -1 : 1); if (i >= cells.length) { O.tableOp(ed, 'rowBelow'); const all = Array.from(c.closest('table')!.querySelectorAll<HTMLTableCellElement>('td,th')); sel(all[i]!); } else if (cells[i]) sel(cells[i]!); return; } if (O.selBlocks(ed)[0]?.closest('li')) { e.preventDefault(); O.exec(ed, e.shiftKey ? 'outdent' : 'indent'); return; } e.preventDefault(); O.exec(ed, 'insertText', '\u2003'); return; }
    if (!mod) return;
    if (k === 'k' && !e.shiftKey) { e.preventDefault(); D.linkDialog(getSelection()?.toString() ?? '', (u, t) => O.insertLink(ed, u, t)); }
    else if ((k === 'f' || k === 'h') && !e.altKey) { e.preventDefault(); toggleFind(true); }
    else if (k === 's') { e.preventDefault(); void saveNow(); }
    else if (k === 'p' && !e.shiftKey) { e.preventDefault(); window.print(); }
    else if (e.altKey && /^[0-6]$/.test(k)) { e.preventDefault(); O.setBlockStyle(ed, k === '0' ? 'p' : 'h' + k); }
    else if (e.altKey && k === 'm') { e.preventDefault(); addCommentFlow(); }
    else if (e.shiftKey && k === 'x') { e.preventDefault(); O.exec(ed, 'strikeThrough'); }
    else if (e.shiftKey && (k === '8' || k === '*')) { e.preventDefault(); O.exec(ed, 'insertUnorderedList'); } else if (e.shiftKey && (k === '7' || k === '&')) { e.preventDefault(); O.exec(ed, 'insertOrderedList'); }
    else if (e.shiftKey && k === 'l') { e.preventDefault(); O.exec(ed, 'justifyLeft'); } else if (e.shiftKey && k === 'e') { e.preventDefault(); O.exec(ed, 'justifyCenter'); } else if (e.shiftKey && k === 'r') { e.preventDefault(); O.exec(ed, 'justifyRight'); } else if (e.shiftKey && k === 'j') { e.preventDefault(); O.exec(ed, 'justifyFull'); }
    else if (e.shiftKey && (e.key === '>' || e.key === '.' )) { e.preventDefault(); O.setSize(ed, Math.min(400, (O.currentSizePt(ed) ?? 11) + 1)); }
    else if (e.shiftKey && (e.key === '<' || e.key === ',')) { e.preventDefault(); O.setSize(ed, Math.max(1, (O.currentSizePt(ed) ?? 11) - 1)); }
    else if (k === ']') { e.preventDefault(); O.setSize(ed, Math.min(400, (O.currentSizePt(ed) ?? 11) + 1)); } else if (k === '[') { e.preventDefault(); O.setSize(ed, Math.max(1, (O.currentSizePt(ed) ?? 11) - 1)); }
    else if (!e.shiftKey && !e.altKey && k === 'e') { e.preventDefault(); O.exec(ed, 'justifyCenter'); } else if (!e.shiftKey && !e.altKey && k === 'j') { e.preventDefault(); O.exec(ed, 'justifyFull'); } else if (!e.shiftKey && !e.altKey && k === 'r') { e.preventDefault(); O.exec(ed, 'justifyRight'); }
    else if (!e.shiftKey && !e.altKey && k === 'm') { e.preventDefault(); O.exec(ed, 'indent'); } else if (e.shiftKey && !e.altKey && k === 'm') { e.preventDefault(); O.exec(ed, 'outdent'); }
    else if (e.shiftKey && k === 'a') { e.preventDefault(); toggleSpan('textTransform', 'uppercase'); } else if (e.shiftKey && k === 'k') { e.preventDefault(); toggleSpan('fontVariantCaps', 'small-caps'); }
    else if (e.key === 'Enter') { e.preventDefault(); O.insertHtml(ed, '<div class="pb" contenteditable="false"></div><p><br></p>'); }
    else if (e.shiftKey && k === ' ') { e.preventDefault(); O.insertHtml(ed, '&nbsp;'); }
    else if (!e.shiftKey && !e.altKey && k === 'd') { e.preventDefault(); openFont(); }
    else if (e.shiftKey && k === 'p') { e.preventDefault(); palette(); }
    else if (k === '/') { e.preventDefault(); D.shortcutsDialog(); }
    else if (e.altKey && k === 'f') { e.preventDefault(); O.insertFootnote(ed, 'Footnote'); }
    else if (e.altKey && k === 'c') { e.preventDefault(); fmtCopy(); } else if (e.altKey && k === 'v') { e.preventDefault(); fmtPaste(); }
    else if (k === '.' ) { e.preventDefault(); O.exec(ed, 'superscript'); } else if (k === ',') { e.preventDefault(); O.exec(ed, 'subscript'); } else if (k === '\\') { e.preventDefault(); O.exec(ed, 'removeFormat'); }
  });
  // the browser collapses the selection when focus moves into a dialog, so keep it and put it back on Apply
  function openFont() { const keep = O.selRange(ed)?.cloneRange() ?? saved; D.fontDialog(FONTS, (c) => { saved = keep; O.spanCss(ed, c.fontFamily ? { ...c, fontFamily: fontStack(c.fontFamily) } : c); }); }
  function openPara() { const keep = O.selRange(ed)?.cloneRange() ?? saved; D.paragraphDialog((c) => { saved = keep; O.blockCss(ed, c); }); }
  function palette() {
    const keep = O.selRange(ed)?.cloneRange() ?? saved;
    const all = tabs.flatMap(([, , el]) => Array.from(el.querySelectorAll<HTMLButtonElement>('button.rb[aria-label]')));
    const q = h('input', { type: 'search', placeholder: 'Type a command, e.g. table, bold, comment', 'aria-label': 'Search commands' }) as HTMLInputElement; const list = h('div.explist'); let close = () => undefined as unknown;
    const draw = () => { const t = q.value.toLowerCase(); list.replaceChildren(...all.filter((b) => (b.getAttribute('aria-label') ?? '').toLowerCase().includes(t)).slice(0, 12).map((b) => h('button.exitem', { type: 'button', onclick: () => { (close as () => void)(); setTimeout(() => { saved = keep; ed.restore(); b.click(); }, 180); } }, h('b', b.getAttribute('aria-label') ?? ''), h('small', b.title.includes('(') ? b.title.slice(b.title.indexOf('(')) : '')))); };
    q.oninput = draw; q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); (list.firstElementChild as HTMLElement | null)?.click(); } };
    draw(); close = modal('Commands', h('div', q, list), [{ label: 'Close' }]);
  }
  // ruler: drag the margin marks (1 cm steps of 0.1)
  for (const side of ['l', 'r'] as const) {
    const m = ruler.querySelector<HTMLElement>('.rm.' + side)!;
    m.onmousedown = (e) => {
      e.preventDefault(); const x0 = e.clientX, v0 = side === 'l' ? doc.page.margin.l : doc.page.margin.r, z = parseFloat(getComputedStyle(paper).zoom) || 1;
      const mv = (ev: MouseEvent) => { const v = Math.min(8, Math.max(0, Math.round((v0 + (side === 'l' ? 1 : -1) * (ev.clientX - x0) / z / PX) * 10) / 10)); if (side === 'l') doc.page.margin.l = v; else doc.page.margin.r = v; applyPage(); };
      const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); onInput(); };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    };
  }
  // drag a cell's right edge to resize its column
  const edgeCell = (e: MouseEvent) => { const c = (e.target as HTMLElement).closest('td,th') as HTMLTableCellElement | null; if (!c || !body.contains(c)) return null; const r = c.getBoundingClientRect(); return e.clientX > r.right - 5 ? c : null; };
  body.addEventListener('mousemove', (e) => { if (!e.buttons) body.style.cursor = edgeCell(e) ? 'col-resize' : ''; });
  body.addEventListener('mousedown', (e) => {
    const c = edgeCell(e); if (!c) return; e.preventDefault();
    const t = c.closest('table')!, idx = c.cellIndex, x0 = e.clientX, w0 = c.getBoundingClientRect().width;
    const mv = (m: MouseEvent) => { const w = Math.max(24, Math.round(w0 + m.clientX - x0)); t.querySelectorAll('tr').forEach((r) => { const k = r.children[idx] as HTMLElement | undefined; if (k) k.style.width = `${w}px`; }); };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); ed.changed(); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  });
  function toggleSpan(prop: 'textTransform' | 'fontVariantCaps', val: string) {
    const r = O.selRange(ed); if (!r || r.collapsed) return;
    const on = getComputedStyle((r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement) as Element)[prop] === val;
    const sp = document.createElement('span'); (sp.style as unknown as Record<string, string>)[prop] = on ? 'none' : val; sp.appendChild(r.extractContents()); r.insertNode(sp); ed.changed();
  }
  let fmt = '';
  function fmtCopy() { const n = getSelection()?.anchorNode; const e = n && (n.nodeType === 1 ? n as HTMLElement : n.parentElement); if (e && ed.el.contains(e)) { const c = getComputedStyle(e); fmt = JSON.stringify({ fontFamily: c.fontFamily, fontSize: c.fontSize, color: c.color, fontWeight: c.fontWeight, fontStyle: c.fontStyle }); toast('Format copied'); } }
  function fmtPaste() { const r = O.selRange(ed); if (!fmt || !r || r.collapsed) return; const sp = document.createElement('span'); Object.assign(sp.style, JSON.parse(fmt)); sp.appendChild(r.extractContents()); r.insertNode(sp); ed.changed(); }
  body.addEventListener('keydown', (e) => { if (e.key === 'F3') { e.preventDefault(); toggleFind(true); go(e.shiftKey ? -1 : 1); } else if (e.key === 'F3') return; });
  function sel(n: Node) { const r = document.createRange(); r.selectNodeContents(n); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); }
  document.addEventListener('keydown', docKeys); function docKeys(e: KeyboardEvent) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !body.contains(e.target as Node)) { e.preventDefault(); void saveNow(); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { /* browser print handles the page */ } }

  const onSel = () => {
    const s = getSelection(); if (!s?.rangeCount) return; const r = s.getRangeAt(0); if (!body.contains(r.commonAncestorContainer) || (document.activeElement !== body && !body.contains(document.activeElement))) return;
    saved = r.cloneRange(); 
    fontBtn.firstElementChild!.textContent = O.currentFont(ed) || doc.page.font; if (document.activeElement !== sizeIn) sizeIn.value = String(O.currentSizePt(ed) ?? doc.page.fontSize); styleBtn.firstElementChild!.textContent = O.currentBlockStyle(ed);
    const t = !!O.curCell(ed); if (t !== inTable) { inTable = t; if (!t && tab === 'table') tab = 'home'; drawTabs(); }
    refreshActive(panels); stats();
    const ph = parseFloat(paper.style.getPropertyValue('--ph')) || 1000; const z = parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1; const rc = r.getBoundingClientRect(); if (rc.height || rc.width) { const pr = paper.getBoundingClientRect(); const pg = Math.floor(((rc.top - pr.top) / z) / ph) + 1; sPage.dataset.cur = String(Math.max(1, pg)); }
    if (root.classList.contains('typewriter') && s.isCollapsed) { const rr = r.getBoundingClientRect(); const sr = scroller.getBoundingClientRect(); if (rr.height) scroller.scrollTop += rr.top - (sr.top + sr.height / 2); }
  };
  document.addEventListener('selectionchange', onSel);
  body.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const li = t.closest('li'); if (li && li.parentElement?.classList.contains('cl') && e.offsetX < 0 + 24 && t === li) { li.dataset.checked = li.dataset.checked === '1' ? '0' : '1'; onInput(); return; }
    const a = t.closest('a'); if (a && (e.ctrlKey || e.metaKey)) { window.open(a.getAttribute('href') ?? '', '_blank', 'noopener'); return; }
    const toc = t.closest('.toc a') as HTMLAnchorElement | null; if (toc) { e.preventDefault(); body.querySelector(toc.getAttribute('href') ?? '#none')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const cm = t.closest<HTMLElement>('.cm'); if (cm) { side = 'none'; setSide('comments'); setTimeout(() => document.getElementById('cm-' + cm.dataset.id)?.scrollIntoView({ block: 'center' })); return; }
    const eq = t.closest<HTMLElement>('.eq'); if (eq) { D.equationDialog(eq.dataset.t ?? '', (html) => { const tmp = document.createElement('div'); tmp.innerHTML = html; eq.replaceWith(tmp.firstElementChild!); onInput(); }); return; }
    imgSelect(t.tagName === 'IMG' ? (t as HTMLImageElement) : null);
  });
  body.addEventListener('paste', (e) => {
    const cd = (e as ClipboardEvent).clipboardData; if (!cd) return; const files = Array.from(cd.files).filter((f) => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); void O.insertImageFiles(ed, files); return; }
    const html = cd.getData('text/html'); if (html) { e.preventDefault(); O.insertHtml(ed, O.cleanPaste(html)); }
  });
  body.addEventListener('drop', (e) => { const f = Array.from((e as DragEvent).dataTransfer?.files ?? []).filter((x) => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); void O.insertImageFiles(ed, f); } });
  body.addEventListener('copy', () => undefined);

  // picture tools
  const imgBar = h('div.imgbar', { hidden: true }); let curImg: HTMLImageElement | null = null;
  function imgSelect(img: HTMLImageElement | null) {
    body.querySelectorAll('img.selimg').forEach((x) => x.classList.remove('selimg')); curImg = img; if (!img) { imgBar.hidden = true; return; }
    const i: HTMLImageElement = img;
    i.classList.add('selimg'); const set = (w: number) => { i.removeAttribute('height'); i.setAttribute('width', String(Math.round(w))); i.style.height = ''; onInput(); place(); };
    const nat = (f: number) => () => set(Math.min(body.clientWidth, (i.naturalWidth || 400)) * f);
    imgBar.replaceChildren(...[['25%', nat(0.25)], ['50%', nat(0.5)], ['75%', nat(0.75)], ['Full', () => set(body.clientWidth)]].map(([l, f]) => h('button.chip', { type: 'button', onclick: f as () => void }, l as string)), h('i.sep'),
      ...([['alignL', 'In line', 'inline'], ['alignL', 'Left', 'left'], ['alignC', 'Centre', 'center'], ['alignR', 'Right', 'right'], ['', 'Wrap left', 'wrapL'], ['', 'Wrap right', 'wrapR']] as const).map(([ic, t, v]) => tb(ic, t, () => { O.imgAlign(i, v); onInput(); place(); }, { text: ic ? undefined : t })),
      tb('info', 'Description for screen readers', () => { const t = h('input', { type: 'text', value: i.alt, maxLength: 200 }) as HTMLInputElement; modal('Picture description', D.field('Describe the picture', t), [{ label: 'Cancel' }, { label: 'Save', primary: true, run: () => { i.alt = t.value; onInput(); } }]); }), tb('trash', 'Delete picture', () => { i.remove(); imgSelect(null); onInput(); }));
    imgBar.hidden = false; place();
    function place() { const r = i.getBoundingClientRect(), b = root.getBoundingClientRect(); imgBar.style.left = Math.max(8, Math.min(r.left - b.left, b.width - 400)) + 'px'; imgBar.style.top = Math.max(8, r.top - b.top - 44) + 'px'; }
  }
  const onResize = () => { doZoom(); };
  window.addEventListener('resize', onResize);
  scroller.addEventListener('scroll', () => { if (curImg && !imgBar.hidden) { const r = curImg.getBoundingClientRect(), b = root.getBoundingClientRect(); imgBar.style.top = Math.max(8, r.top - b.top - 44) + 'px'; } });
  // drag corner to resize
  let drag: { x: number; w: number; img: HTMLImageElement } | null = null;
  body.addEventListener('pointerdown', (e) => { const t = e.target as HTMLElement; if (t.tagName === 'IMG' && (t as HTMLImageElement).classList.contains('selimg')) { const r = t.getBoundingClientRect(); if (e.clientX > r.right - 18 && e.clientY > r.bottom - 18) { drag = { x: e.clientX, w: r.width / (parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1), img: t as HTMLImageElement }; e.preventDefault(); (t as HTMLElement).setPointerCapture?.(e.pointerId); } } });
  window.addEventListener('pointermove', (e) => { if (!drag) return; const z = parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1; drag.img.removeAttribute('height'); drag.img.style.height = ''; drag.img.setAttribute('width', String(Math.max(24, Math.round(drag.w + (e.clientX - drag.x) / z)))); });
  window.addEventListener('pointerup', () => { if (drag) { drag = null; onInput(); } });

  // ---------- assemble ----------
  const dropHint = h('div.drophint', 'Drop a file to open it as a new document');
  root.replaceChildren(top, h('div.ribbon', tabBar, panels), findBar, h('div.edbody', scroller, sideBox), bar, slash, imgBar, dropHint, pageStyle);
  root.classList.add('ed');
  document.title = `${doc.title} - MeeDoc`;
  applyPage(); drawTabs(); updateStats(); renderSide();
  new ResizeObserver(() => { doZoom(); updateStats(); }).observe(scroller);
  document.execCommand('styleWithCSS', false, 'true'); document.execCommand('defaultParagraphSeparator', false, 'p');
  setTimeout(() => { if (!/^(<p><br><\/p>)?$/.test(doc.html)) return; ed.focus(); }, 50);
  const bye = () => { if (dirtyHtml) { doc.html = serialize(); doc.updated = Date.now(); void host.save(doc); } };
  window.addEventListener('beforeunload', bye);
  void TEMPLATES;
  return {
    flush: () => commit(), tab: (t: string) => { tab = t; drawTabs(); },
    destroy() { bye(); offDrive(); document.removeEventListener('selectionchange', onSel); document.removeEventListener('keydown', docKeys); window.removeEventListener('resize', onResize); pgStyle.remove(); clearTimeout(pgT); window.removeEventListener('beforeunload', bye); closePop(); (window as unknown as { speechSynthesis?: SpeechSynthesis }).speechSynthesis?.cancel(); root.classList.remove('ed', 'focus', 'typewriter', 'hasside'); },
  };
}

import { h, toast } from '../ui/dom';
import { at, ctxMenu, icon, tb, refreshActive, menu, SEP, type Item, popover, closePop, colorPanel, modal, ask, debounce } from './ui';
import { rb, arrow, split, row, rows, col, bar, group, fit, openGroup, closeGroups, watchGroups } from './ribbon';
import { layoutPages, GAP } from './pages';
import { COVERS, coverHtml, diagramDialog, ART_TEXT } from './extras';
import * as O from './ops';
import * as D from './dialogs';
import { learnWord, loadWords, misspelt, spellReady, suggest } from './spell';
import * as M from './media';
import { readList, fillFields, mergeAll, compareHtml, checkText, readingEase, type Issue } from './tools';
import { importFile, IMPORT_ACCEPT } from '../importers';
import { SHAPES, shapeUri } from './gen';
import { FONTS, FONT_GROUPS, SIZES, LANGS, SPEECH_LANG, MARGINS, THEMES } from './data';
import { chartUri, type ChartKind } from './gen';
import { EXPORTS, exportDoc, download, type ExportKind } from '../exporters';
import { pageDims, fillTokens, SIZES as PSIZES } from '../io/page';
import { fontStack } from '../io/fonts';
import { FONT_ALIAS } from '../io/page';
import { countWords, addVersion, versions, delVersion, type DocRec } from '../store';
import { driveInfo, onDrive } from '../drive';
import { meeAssets, meeAppName, refreshLinked, sourceUrl } from '../meelink';

export type Host = {
  doc: DocRec; author: string;
  save(d: DocRec): Promise<void>; saveDrive(): void; driveConnect(): void;
  goHome(): void; newDoc(): void; openFile(): void; duplicate(): void; remove(): void; openHtml(title: string, html: string, page: DocRec['page']): void;
  topRight: HTMLElement[]; theme(): void;
};
/** Other words people type for a command. */
const ALSO: Record<string, string> = { Orientation: 'landscape portrait rotate page', 'Paper size': 'a4 letter legal a3', 'Table of contents from your headings': 'toc index', 'Page break': 'new page', Pictures: 'image photo insert', 'Track changes': 'suggest suggesting', 'Art text': 'wordart', 'Find': 'search', 'Page colour': 'background color', 'Text colour': 'font color', Columns: 'newspaper two', 'Diagram: steps, cycle, pyramid, organisation, timeline': 'smartart flowchart process hierarchy' };
const PX = 37.7953; // CSS pixels per centimetre

export function mountEditor(root: HTMLElement, host: Host) {
  const doc = host.doc;
  let dirtyHtml = false, findOn = false, zoomMode: 'fit' | 'page' | number = 'fit';
  const body = h('div.sheet', { contenteditable: 'true', spellcheck: true, role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Document text' }) as HTMLElement;
  body.innerHTML = doc.html; const lock = () => body.querySelectorAll<HTMLElement>('.eq,.toc,.pb').forEach((x) => { x.contentEditable = 'false'; }); lock();
  if (body.querySelector('.toc:empty')) O.updateToc({ el: body, changed: () => undefined } as unknown as O.Ed); // templates come with an unfilled contents list
  let saved: Range | null = null;
  const ed: O.Ed = { el: body, comments: doc.comments, author: host.author, focus: () => body.focus({ preventScroll: true }), restore: () => { const cur = getSelection(); if (document.activeElement === body && cur?.rangeCount && body.contains(cur.anchorNode)) return; body.focus({ preventScroll: true }); if (saved) { const s = getSelection()!; s.removeAllRanges(); s.addRange(saved); } }, changed: () => onInput() };

  // ---------- paper ----------
  const pageStyle = h('style'), pgStyle = document.createElement('style'); document.head.append(pgStyle);
  const under = h('div.pgs', { 'aria-hidden': 'true' }), over = h('div.pgs.over', { 'aria-hidden': 'true' }); // watermarks below the text; page gaps, headers and borders above it
  const paper = h('div.paper', under, body, over), ruler = h('div.ruler', { 'aria-label': 'Ruler: drag the blue marks to change the left and right margins' }, h('div.rticks'), h('div.rm.l', { title: 'Left margin' }), h('div.rm.r', { title: 'Right margin' }));
  ruler.hidden = localStorage.getItem('meedoc.ruler') === '0';
  const wrap = h('div.paperwrap', ruler, paper), scroller = h('div.scroller', wrap);
  let pages = 1, curPage = 1, pgT = 0;
  const pageH = () => parseFloat(paper.style.getPropertyValue('--ph')) || 1000;
  const paginate = () => {
    const ph = pageH(), p = doc.page, web = paper.classList.contains('web'), one = web || p.cols > 1;
    pages = layoutPages(paper, body, pgStyle, ph, !one);
    const H = pages * (ph + GAP) - GAP; paper.style.minHeight = web ? '' : `${H}px`;
    const mt = p.margin.t * PX, mb = p.margin.b * PX, hd = fillTokens(p.header, doc.title), ft = fillTokens(p.footer, doc.title), U: HTMLElement[] = [], V: HTMLElement[] = []; numberLinks();
    for (let k = 0; k < (web ? 0 : pages); k++) {
      const y = k * (ph + GAP), hh = one ? 'auto' : `${ph}px`;
      if (p.watermark) U.push(h('div.wm', { style: { top: `${y}px`, height: `${ph}px` } }, p.watermark));
      if (k) V.push(h('div.pggap', { style: { top: `${y - GAP - mb}px`, height: `${mb + GAP + mt}px`, borderTopWidth: '0' } }, h('i', { style: { top: `${mb}px`, height: `${GAP}px` } })));
      if (p.border) V.push(h('div.pgborder', { style: one ? { top: '0', bottom: '0' } : { top: `${y}px`, height: hh } }));
      if (!k && p.firstPlain) continue;
      if (hd) V.push(h('div.hf', { style: { top: `${y + mt / 2 - 6}px` } }, hd));
      const n = [ft, p.pageNumbers ? `Page ${k + 1}` : ''].filter(Boolean).join('   '); if (n) V.push(h('div.hf', { style: one ? { bottom: `${mb / 2 - 6}px` } : { top: `${y + ph - mb / 2 - 6}px` } }, n));
    }
    under.replaceChildren(...U); over.replaceChildren(...V); updateStats();
  };
  const pageOf = (x: Element) => Math.min(pages, Math.max(1, Math.floor((x.getBoundingClientRect().top - paper.getBoundingClientRect().top) / zoomNow() / (pageH() + GAP)) + 1));
  /** Page numbers in the contents list and in page references. Runs after the pages are laid out. */
  const numberLinks = () => { if (paper.classList.contains('web') || doc.page.cols > 1) return; body.querySelectorAll<HTMLElement>('.toc a[href^="#"], a[data-n="page"]').forEach((a) => { const x = body.querySelector(`[id="${a.getAttribute('href')!.slice(1).replace(/\W/g, '')}"]`); if (!x) return; const n = String(pageOf(x)); if (a.dataset.n) { if (a.textContent !== `page ${n}`) a.textContent = `page ${n}`; return; } let s = a.parentElement!.querySelector('.tpn'); if (!s) { s = h('span.tpn'); a.after(s); } if (s.textContent !== n) s.textContent = n; }); };
  const schedulePaginate = () => { clearTimeout(pgT); pgT = window.setTimeout(paginate, 90); };
  /** Centimetre scale that counts outwards from the left margin, like a desktop editor. */
  const drawRuler = () => { const p = doc.page, w = pageDims(p)[0], t: string[] = []; for (let i = -Math.floor(p.margin.l * 2); i <= (w - p.margin.l) * 2; i++) { const x = (p.margin.l + i / 2) * PX; t.push(i % 2 === 0 ? (i && Math.abs(i / 2 - (w - p.margin.l - p.margin.r)) > .25 ? `<text x="${x}" y="13">${Math.abs(i / 2)}</text>` : '') : `<path d="M${x} 7v5"/>`); t.push(`<path d="M${x + PX / 4} 8.500v2"/>`); } ruler.querySelector('.rticks')!.innerHTML = `<svg width="${w * PX}" height="19">${t.join('')}</svg>`; };
  const applyPage = () => {
    const p = doc.page, [w, ph] = pageDims(p), web = paper.classList.contains('web');
    paper.style.cssText = `--w:${w}cm;--ph:${ph * PX}px;--mt:${p.margin.t}cm;--mr:${p.margin.r}cm;--mb:${p.margin.b}cm;--ml:${p.margin.l}cm;--pg:${p.color};--accent:${p.accent || 'inherit'};--hf:${p.headFont ? fontStack(p.headFont) : 'inherit'}`;
    body.style.cssText = `font-family:${fontStack(p.font)};font-size:${p.fontSize}pt;line-height:${p.lineHeight};--gap:${p.paraGap}pt;column-count:${web ? 1 : p.cols};`; body.dir = p.rtl ? 'rtl' : 'ltr'; body.lang = p.lang;
    ruler.style.cssText = paper.style.cssText; drawRuler();
    for (const g of [gallery, root]) { g.style.setProperty('--gh', p.headFont ? fontStack(p.headFont) : fontStack(p.font)); g.style.setProperty('--gb', fontStack(p.font)); g.style.setProperty('--ga', p.accent || 'var(--text)'); }
    paper.classList.toggle('darkpaper', isDark(p.color)); markTheme(); refreshActive(panels);
    const m = p.margin, q = (t: string) => fillTokens(t, doc.title).replace(/["\\<]/g, ''); pageStyle.textContent = `@media print{@page{size:${p.landscape ? 'landscape ' : ''}${p.size === 'Letter' ? 'letter' : p.size === 'Legal' ? 'legal' : p.size === 'Tabloid' ? '11in 17in' : p.size};margin:${m.t}cm ${m.r}cm ${m.b}cm ${m.l}cm;${p.header ? `@top-center{content:"${q(p.header)}";font:9pt sans-serif;color:#777}` : ''}${p.footer || p.pageNumbers ? `@bottom-center{content:"${q(p.footer)}${p.pageNumbers ? ' Page " counter(page)' : '"'};font:9pt sans-serif;color:#777}` : ''}}${p.firstPlain ? '@page :first{@top-center{content:none}@bottom-center{content:none}}' : ''}.paper{background:${p.color} !important}}`;
    doZoom(); paginate();
  };
  const isDark = (c: string) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 90; };
  const zoomNow = () => parseFloat((wrap.style as unknown as Record<string, string>).zoom!) || 1;
  const doZoom = () => {
    const [w, ph] = pageDims(doc.page), room = scroller.clientWidth - 28; let z = zoomMode === 'fit' ? (paper.classList.contains('web') ? 1 : Math.min(1, room / (w * PX))) : zoomMode === 'page' ? Math.min(room / (w * PX), (scroller.clientHeight - 60) / (ph * PX)) : zoomMode; z = Math.max(0.3, z || 1);
    if (paper.classList.contains('web')) { paper.style.width = `${Math.max(280, room) / z}px`; } (wrap.style as unknown as Record<string, string>).zoom = String(z); zoomLbl.textContent = Math.round(z * 100) + '%'; zoomSl.value = String(Math.round(z * 100)); refreshActive(panels);
  };
  const zoomLbl = h('button.zoomlbl', { type: 'button', title: 'Zoom: click for choices', 'aria-label': 'Zoom choices', onclick: () => menu(zoomLbl, [{ label: 'Fit page width', on: zoomMode === 'fit', run: () => { zoomMode = 'fit'; doZoom(); } }, { label: 'Fit one page', on: zoomMode === 'page', run: () => { zoomMode = 'page'; doZoom(); } }, SEP, ...[.5, .75, 1, 1.25, 1.5, 2].map((z) => ({ label: `${z * 100}%`, run: () => { zoomMode = z; doZoom(); } }))]) }, '100%');
  const zoomSl = h('input.zoomsl', { type: 'range', min: '30', max: '300', step: '5', value: '100', 'aria-label': 'Zoom', oninput: () => { zoomMode = +zoomSl.value / 100; doZoom(); } }) as HTMLInputElement;

  // ---------- state, saving ----------
  const status = h('span.savestate', { role: 'status' }, 'Saved on this device');
  const title = h('input.doctitle', { type: 'text', value: doc.title, 'aria-label': 'Document name', maxLength: 200, oninput: () => { doc.title = title.value || 'Untitled document'; document.title = `${doc.title} - MeeDoc`; schedulePaginate(); save(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } } }) as HTMLInputElement;
  const serialize = () => { const c = body.cloneNode(true) as HTMLElement; c.querySelectorAll('.sel,.selimg').forEach((n) => n.classList.remove('sel', 'selimg')); c.querySelectorAll('img').forEach((i) => { if (!i.getAttribute('class')) i.removeAttribute('class'); }); return c.innerHTML; };
  const commit = async (snapshot = false) => {
    doc.html = serialize(); doc.words = countWords(body.innerText); doc.updated = Date.now(); doc.dirty = true; doc.comments = ed.comments;
    await host.save(doc); dirtyHtml = false; status.textContent = 'Saved on this device'; status.classList.remove('wait');
    if (snapshot) await addVersion(doc); host.saveDrive();
  };
  const save = debounce(() => { void commit(); }, 700);
  const snap = debounce(() => { void addVersion(doc); }, 120_000);
  const stats = debounce(() => updateStats(), 250);
  function onInput(typing = false) { record(typing); schedulePaginate(); body.querySelectorAll('p > ul, p > ol, p > table, p > blockquote, p > h1, p > h2, p > h3, p > pre').forEach((n) => { const p = n.parentElement!; if (p.tagName === 'P' && p.parentElement) p.replaceWith(...Array.from(p.childNodes)); }); dirtyHtml = true; spellSoon(); status.textContent = 'Saving...'; status.classList.add('wait'); save(); snap(); stats(); renderSide(); }

  // ---------- undo ----------
  // The browser only undoes typing. Table, margin, theme and picture changes are ours, so every change is kept as a snapshot instead.
  type Snap = { html: string; page: string; at: [number[], number, number[], number] | null };
  const pathTo = (n: Node): number[] => { const p: number[] = []; for (let x: Node = n; x !== body && x.parentNode; x = x.parentNode) p.unshift(Array.prototype.indexOf.call(x.parentNode.childNodes, x)); return p; };
  const nodeAt = (p: number[]) => { let n: Node = body; for (const i of p) { if (!n.childNodes[i]) break; n = n.childNodes[i]!; } return n; };
  const take = (): Snap => { const r = O.selRange(ed) ?? (saved && body.contains(saved.startContainer) ? saved : null); return { html: serialize(), page: JSON.stringify(doc.page), at: r ? [pathTo(r.startContainer), r.startOffset, pathTo(r.endContainer), r.endOffset] : null }; };
  const hist: Snap[] = [take()]; let hi = 0, runStart = 0, recT = 0, recTyping = false;
  const capture = () => {
    clearTimeout(recT); recT = 0; const s = take(), c = hist[hi]!; if (s.html === c.html && s.page === c.page) return;
    hist.length = hi + 1; const now = Date.now(); if (recTyping && runStart && now - runStart < 2500) hist[hi] = s; else { hist.push(s); hi++; runStart = recTyping ? now : 0; }
    let size = 0; for (let i = hist.length - 1; i > 0; i--) { size += hist[i]!.html.length; if (size > 6e7 || hist.length - i > 200) { hist.splice(0, i); hi = hist.length - 1; break; } } // about 60 MB of text at most
    paintUndo();
  };
  function record(typing: boolean) { if (recT && recTyping && !typing) capture(); clearTimeout(recT); recTyping = typing; recT = window.setTimeout(capture, typing ? 250 : 0); }
  const travel = (d: number) => {
    if (recT) capture(); if (!hist[hi + d]) return; hi += d; runStart = 0; const s = hist[hi]!; imgSelect(null); body.innerHTML = s.html; doc.page = JSON.parse(s.page) as DocRec['page']; body.focus({ preventScroll: true });
    if (s.at) { const r = document.createRange(); const lim = (n: Node, o: number) => Math.min(o, n.nodeType === 3 ? n.textContent!.length : n.childNodes.length); const a = nodeAt(s.at[0]), b = nodeAt(s.at[2]); r.setStart(a, lim(a, s.at[1])); r.setEnd(b, lim(b, s.at[3])); const g = getSelection()!; g.removeAllRanges(); g.addRange(r); }
    applyPage(); onInput(); clearTimeout(recT); recT = 0; paintUndo(); onSel();
  };
  const undoBtn = tb('undo', 'Undo', () => travel(-1), { key: 'Ctrl Z' }), redoBtn = tb('redo', 'Redo', () => travel(1), { key: 'Ctrl Y' });
  const paintUndo = () => { undoBtn.disabled = hi === 0; redoBtn.disabled = hi >= hist.length - 1; }; paintUndo();

  // ---------- ribbon ----------
  const imgBar = h('div.imgbar', { hidden: true }); let curImg: HTMLImageElement | null = null;
  const act = (cmd: string) => () => { if (!body.contains(getSelection()?.anchorNode ?? null)) return false; try { return document.queryCommandState(cmd); } catch { return false; } };
  const X = (cmd: string, v?: string) => () => O.exec(ed, cmd, v);
  const drop = (name: string, label: string, items: () => Item[], text?: string, big = false) => { const b = arrow(rb(name, label, () => menu(b, items()), { text, big })); return b; };
  const mini = (label: string, open: (b: HTMLButtonElement) => void) => { const b = tb('', label, () => open(b)); b.append(icon('chevron', 10)); b.classList.add('mini', 'drop'); b.setAttribute('aria-haspopup', 'true'); return b; };

  // -- font
  const fontBtn = h('button.rb.combo.fontbtn.drop', { type: 'button', title: 'Font', 'aria-label': 'Font', 'aria-haspopup': 'true', onmousedown: (e: Event) => e.preventDefault(), onclick: () => fontMenu() }, h('span', 'Calibri'), icon('chevron', 10)) as HTMLButtonElement;
  const setSizeFromBox = () => { const v = parseFloat(sizeIn.value); if (v >= 1 && v <= 400) O.setSize(ed, v); };
  const sizeIn = h('input.sizein', { type: 'text', inputMode: 'decimal', value: '11', 'aria-label': 'Font size', title: 'Font size', onfocus: () => sizeIn.select(), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); setSizeFromBox(); ed.focus(); } }, onchange: setSizeFromBox }) as HTMLInputElement;
  const sizeBox = h('span.combo.sizebox', sizeIn, mini('Font sizes', () => menu(sizeBox, SIZES.map((s) => ({ label: String(s), on: String(s) === sizeIn.value, run: () => O.setSize(ed, s) })))));
  const step = (d: number) => () => { const cur = O.currentSizePt(ed) ?? 11; O.setSize(ed, d > 0 ? (SIZES.find((s) => s > cur) ?? cur + 2) : ([...SIZES].reverse().find((s) => s < cur) ?? Math.max(1, cur - 1))); };
  function fontMenu() {
    const q = h('input.menufind', { type: 'search', placeholder: 'Find a font', 'aria-label': 'Find a font' }) as HTMLInputElement; const list = h('div.menu.fontlist');
    const item = (f: string) => h('button.mi' + (f === fontBtn.firstElementChild!.textContent ? '.on' : ''), { type: 'button', onclick: () => { closePop(); O.setFont(ed, f); } }, h('span.milabel', { style: { fontFamily: fontStack(f) } }, f));
    const draw = () => { const t = q.value.toLowerCase(); list.replaceChildren(...Object.entries(FONT_GROUPS).flatMap(([g, fs]) => { const hit = fs.filter((f) => f.toLowerCase().includes(t)); return hit.length ? [h('div.mihead', g), ...hit.map(item)] : []; })); if (!list.childElementCount) list.append(h('p.hint', 'No font with that name.')); };
    q.oninput = draw; draw(); popover(fontBtn, h('div', q, list)); setTimeout(() => q.focus());
  }
  const colorBtn = (name: string, label: string, apply: (c: string | null) => void, init: string) => {
    const line = h('i.cbar', { style: { background: init } }); let cur = init;
    const b = rb(name, label, () => apply(cur)); b.append(line);
    const dd = mini(label + ' choices', () => popover(b, colorPanel((c) => { closePop(); if (c) { cur = c; line.style.background = c; } apply(c); }, label)));
    return split(b, dd);
  };
  const span = (css: Record<string, string>) => () => O.spanCss(ed, css);
  const underlineDrop = mini('Underline styles', (b) => menu(b, ([['Single', 'solid'], ['Double', 'double'], ['Dotted', 'dotted'], ['Dashed', 'dashed'], ['Wavy', 'wavy']] as const).map(([l, s]) => ({ label: l, style: `text-decoration:underline ${s}`, run: span({ textDecorationLine: 'underline', textDecorationStyle: s }) }))));
  const effects = drop('effects', 'Text effects', () => [...ART_TEXT.map(([l, css]) => ({ label: l, pic: sample(css), run: span(css) })), SEP, { label: 'Small caps', icon: 'case', run: span({ fontVariantCaps: 'small-caps' }) }, { label: 'Wide letter spacing', icon: 'autofit', run: span({ letterSpacing: '2pt' }) }, { label: 'Remove effects', icon: 'clear', run: span({ textShadow: 'none', letterSpacing: 'normal', fontVariantCaps: 'normal' }) }]);
  const sample = (css: Record<string, string>) => h('span.artsample', { style: { ...css, letterSpacing: '' } }, 'A');
  const caseMenu = drop('case', 'Change case', () => [{ label: 'Sentence case.', run: () => O.changeCase(ed, 'sentence') }, { label: 'lowercase', run: () => O.changeCase(ed, 'lower') }, { label: 'UPPERCASE', run: () => O.changeCase(ed, 'upper') }, { label: 'Capitalize Each Word', run: () => O.changeCase(ed, 'title') }]);
  const clearBtn = rb('clear', 'Clear all formatting', () => { O.exec(ed, 'removeFormat'); ed.restore(); O.blockCss(ed, { textAlign: '', textIndent: '', margin: '', lineHeight: '', backgroundColor: '', border: '', padding: '' }); O.setBlockStyle(ed, 'p'); }, { key: 'Ctrl \\' });

  // -- paragraph
  const inUl = () => !!O.selBlocks(ed)[0]?.closest('ul:not(.cl)'), inOl = () => !!O.selBlocks(ed)[0]?.closest('ol');
  const marker = (): string => (O.selBlocks(ed)[0]?.closest('ul,ol') as HTMLElement | null)?.style.listStyleType.replace(/["']/g, '').trim() ?? '';
  const lib = (b: HTMLElement, tag: 'ul' | 'ol', head: string, opts: [string, string[]][]) => popover(b, h('div.lib', h('div.mihead', head), h('div.libgrid', ...opts.map(([css, show]) => h('button.libtile' + (marker() === css.replace(/'/g, '').trim() ? '.on' : ''), { type: 'button', 'aria-label': `${head}: ${show[0]}`, onclick: () => { closePop(); O.listStyle(ed, tag, css); } }, ...(tag === 'ul' ? [h('b', show[0]!)] : show.map((s) => h('span', s, h('i'))))))),
    h('button.mi', { type: 'button', onclick: () => { closePop(); O.exec(ed, tag === 'ul' ? 'insertUnorderedList' : 'insertOrderedList'); } }, icon('x', 16), h('span.milabel', 'Remove the list, or make a plain one'))));
  const bullets = split(rb('ul', 'Bullets', X('insertUnorderedList'), { key: 'Ctrl Shift 8', active: inUl }), mini('Bullet library', (b) => lib(b, 'ul', 'Bullet library', [['disc', ['•']], ['circle', ['○']], ['square', ['▪']], ["'✓ '", ['✓']], ["'➤ '", ['➤']], ["'★ '", ['★']], ["'→ '", ['→']], ["'– '", ['–']]])));
  const numbers = split(rb('ol', 'Numbering', X('insertOrderedList'), { key: 'Ctrl Shift 7', active: inOl }), mini('Numbering library', (b) => lib(b, 'ol', 'Numbering library', [['decimal', ['1.', '2.', '3.']], ['decimal-leading-zero', ['01.', '02.', '03.']], ['lower-alpha', ['a.', 'b.', 'c.']], ['upper-alpha', ['A.', 'B.', 'C.']], ['lower-roman', ['i.', 'ii.', 'iii.']], ['upper-roman', ['I.', 'II.', 'III.']]])));
  const curLine = () => { const b = O.selBlocks(ed)[0]; return b?.style.lineHeight || String(doc.page.lineHeight); };
  const lineMenu = drop('spacing', 'Line and paragraph spacing', () => { const on = curLine(); return [...[1, 1.15, 1.5, 2, 2.5, 3].map((v) => ({ label: v.toFixed(2).replace(/0$/, ''), on: on === String(v), run: () => O.setBlockCss(ed, 'lineHeight', String(v)) })), SEP, { label: 'Add space before', run: () => O.setBlockCss(ed, 'marginTop', '12pt') }, { label: 'Add space after', run: () => O.setBlockCss(ed, 'marginBottom', '12pt') }, { label: 'Remove space around', run: () => O.blockCss(ed, { marginTop: '0', marginBottom: '0' }) }, SEP, { label: 'More line spacing choices...', run: () => openPara() }]; });
  const LN = '1px solid #475569';
  const paraBorders = drop('borders', 'Borders', () => [{ label: 'Bottom border', run: () => O.blockCss(ed, { borderBottom: LN, paddingBottom: '3px' }) }, { label: 'Top border', run: () => O.blockCss(ed, { borderTop: LN, paddingTop: '3px' }) }, { label: 'Left border', run: () => O.blockCss(ed, { borderLeft: '3px solid #2563eb', paddingLeft: '8px' }) }, { label: 'Box', run: () => O.blockCss(ed, { border: LN, padding: '4px 8px' }) }, { label: 'No border', run: () => O.blockCss(ed, { border: '', padding: '' }) }, SEP, { label: 'Horizontal line', icon: 'hr', run: () => O.insertHtml(ed, '<hr><p><br></p>') }, { label: 'Borders and shading...', run: () => openPara() }]);
  const marksBtn = rb('marks', 'Show paragraph marks', () => { paper.classList.toggle('marks'); refreshActive(panels); }, { active: () => paper.classList.contains('marks') });
  const sortBtn = drop('sortaz', 'Sort lines or table rows', () => [{ label: 'A to Z', hint: 'smallest first', run: () => O.sortBlocks(ed, false) }, { label: 'Z to A', hint: 'largest first', run: () => O.sortBlocks(ed, true) }]);

  let painting: string | null = null;
  const paintBtn = rb('painter', 'Format Painter: copy the look of the text at the cursor, then select text to give it that look', () => {
    if (painting) { painting = null; refreshActive(panels); return; }
    const n = (O.selRange(ed) ?? saved)?.startContainer; const e = n && (n.nodeType === 1 ? (n as HTMLElement) : n.parentElement); if (!e || !body.contains(e)) { toast('Click in the text whose look you want to copy.', 'err'); return; }
    painting = look(e); toast('Now select the text that should look the same.'); refreshActive(panels);
  }, { text: 'Format Painter', active: () => !!painting });
  const look = (e: Element) => { const c = getComputedStyle(e); return JSON.stringify({ fontFamily: c.fontFamily, fontSize: `${Math.round(parseFloat(c.fontSize) * 7.5) / 10}pt`, color: c.color, fontWeight: c.fontWeight, fontStyle: c.fontStyle, textDecorationLine: c.textDecorationLine, ...(c.backgroundColor !== 'rgba(0, 0, 0, 0)' && getComputedStyle(e).display === 'inline' ? { backgroundColor: c.backgroundColor } : {}) }); };
  body.addEventListener('mouseup', () => { if (!painting) return; const r = O.selRange(ed); if (r && !r.collapsed) { const css = JSON.parse(painting) as Record<string, string>; painting = null; O.spanCss(ed, css); refreshActive(panels); } });

  // -- styles
  const STYLES: [string, string][] = [['p', 'Normal'], ['nospace', 'No Spacing'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['title', 'Title'], ['subtitle', 'Subtitle'], ['quote', 'Quote'], ['h4', 'Heading 4'], ['code', 'Code']];
  function applyStyle(k: string) {
    ed.restore(); for (const b of O.selBlocks(ed)) if (b.style.marginBottom === '0px' && b.style.lineHeight === '1') Object.assign(b.style, { marginTop: '', marginBottom: '', lineHeight: '' });
    O.setBlockStyle(ed, k === 'nospace' ? 'p' : k); if (k === 'nospace') O.blockCss(ed, { marginTop: '0px', marginBottom: '0px', lineHeight: '1' }); onSel();
  }
  const curStyle = () => { const b = O.selBlocks(ed)[0]; const n = O.currentBlockStyle(ed); return n === 'Normal' && b?.style.marginBottom === '0px' && b.style.lineHeight === '1' ? 'No Spacing' : n; };
  const styleTile = (k: string, l: string) => h('button.gtile', { type: 'button', title: l, 'aria-label': `Style: ${l}`, 'data-style': l, onmousedown: (e: Event) => e.preventDefault(), onclick: () => { closePop(); applyStyle(k); } }, h('span.gt-' + k, l));
  const gallery = h('div.gallery', ...STYLES.map(([k, l]) => styleTile(k, l)));
  const styleMore = h('button.gexp', { type: 'button', title: 'All styles', 'aria-label': 'All styles', 'aria-haspopup': 'true', onmousedown: (e: Event) => e.preventDefault(), onclick: () => { popover(styleBox, h('div.gall', h('div.gallgrid', ...STYLES.map(([k, l]) => styleTile(k, l))), h('hr'), h('button.mi', { type: 'button', onclick: () => { closePop(); clearBtn.click(); } }, icon('clear', 18), h('span.milabel', 'Clear formatting')), h('button.mi', { type: 'button', onclick: () => { closePop(); showTab('design'); } }, icon('themes', 18), h('span.milabel', 'Change how styles look (Design tab)')))); markStyle(); } }, icon('expand', 14));
  const styleBox = h('div.gbox', gallery, styleMore);
  const markStyle = () => { const n = curStyle(); document.querySelectorAll<HTMLElement>('.gtile[data-style]').forEach((t) => t.classList.toggle('on', t.dataset.style === n)); };

  const pasteText = async (plain: boolean) => { ed.restore(); try { const items = await navigator.clipboard.read(); for (const it of items) { const img = it.types.find((t) => t.startsWith('image/')); if (img) { await O.insertImageFiles(ed, [new File([await it.getType(img)], 'picture', { type: img })]); return; } if (!plain && it.types.includes('text/html')) { O.insertHtml(ed, O.cleanPaste(await (await it.getType('text/html')).text())); return; } if (it.types.includes('text/plain')) { document.execCommand('insertText', false, await (await it.getType('text/plain')).text()); ed.changed(); return; } } } catch { toast('Your browser blocked reading the clipboard. Press Ctrl V instead.', 'err'); } };
  const cutCopy = (cmd: 'cut' | 'copy') => () => { ed.restore(); const r = O.selRange(ed); if (!r || r.collapsed) { toast('Select something first.', 'err'); return; } document.execCommand(cmd); if (cmd === 'cut') ed.changed(); };
  const pasteBtn = h('span.bigsplit', rb('paste', 'Paste', () => void pasteText(false), { key: 'Ctrl V', text: 'Paste', big: true }), mini('Paste choices', (b) => menu(b, [{ label: 'Keep formatting', icon: 'paste', hint: 'Ctrl V', run: () => void pasteText(false) }, { label: 'Text only', icon: 'files', hint: 'Ctrl Shift V', run: () => void pasteText(true) }])));
  const selectMenu = drop('select', 'Select', () => [{ label: 'Select all', hint: 'Ctrl A', icon: 'select', run: () => { ed.focus(); document.execCommand('selectAll'); } }, { label: 'Select this paragraph', icon: 'marks', run: () => { ed.restore(); const b = O.selBlocks(ed)[0]; if (b) { const r = document.createRange(); r.selectNodeContents(b); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); } } }], 'Select');
  const speech = () => SPEECH_LANG[doc.page.lang] ?? 'en-IN';
  const micBtn = rb('mic', 'Dictate: speak and it types', () => O.dictate(ed, speech(), (on) => { micBtn.classList.toggle('rec', on); }), { text: 'Dictate', big: true });
  const home = h('div.rpanel',
    group('Clipboard', 'paste', 3, [pasteBtn, col(rb('cut', 'Cut', cutCopy('cut'), { key: 'Ctrl X', text: 'Cut' }), rb('copy', 'Copy', cutCopy('copy'), { key: 'Ctrl C', text: 'Copy' }), paintBtn)]),
    group('Font', 'fonts', 6, [rows(
      row(fontBtn, sizeBox, rb('grow', 'Larger text', step(1), { key: 'Ctrl ]' }), rb('shrink', 'Smaller text', step(-1), { key: 'Ctrl [' }), bar(), caseMenu, clearBtn),
      row(rb('bold', 'Bold', X('bold'), { key: 'Ctrl B', active: act('bold') }), rb('italic', 'Italic', X('italic'), { key: 'Ctrl I', active: act('italic') }), split(rb('underline', 'Underline', X('underline'), { key: 'Ctrl U', active: act('underline') }), underlineDrop), rb('strike', 'Strikethrough', X('strikeThrough'), { key: 'Ctrl Shift X', active: act('strikeThrough') }), rb('sub', 'Subscript', X('subscript'), { key: 'Ctrl ,', active: act('subscript') }), rb('sup', 'Superscript', X('superscript'), { key: 'Ctrl .', active: act('superscript') }), bar(),
        effects, colorBtn('highlight', 'Highlight', (c) => O.exec(ed, 'hiliteColor', c ?? 'transparent'), '#ffe066'), colorBtn('color', 'Text colour', (c) => O.exec(ed, 'foreColor', c ?? '#000000'), '#e03131')))], ['Font window', () => openFont()]),
    group('Paragraph', 'alignL', 5, [rows(
      row(bullets, numbers, rb('check', 'Checklist', () => O.toggleChecklist(ed), { active: () => !!O.selBlocks(ed)[0]?.closest('ul.cl') }), bar(), rb('outdent', 'Decrease indent', X('outdent'), { key: 'Ctrl Shift M' }), rb('indent', 'Increase indent', X('indent'), { key: 'Ctrl M' }), bar(), sortBtn, marksBtn),
      row(rb('alignL', 'Align left', X('justifyLeft'), { key: 'Ctrl Shift L', active: act('justifyLeft') }), rb('alignC', 'Centre', X('justifyCenter'), { key: 'Ctrl E', active: act('justifyCenter') }), rb('alignR', 'Align right', X('justifyRight'), { key: 'Ctrl R', active: act('justifyRight') }), rb('alignJ', 'Justify', X('justifyFull'), { key: 'Ctrl J', active: act('justifyFull') }), bar(), lineMenu, colorBtn('shading', 'Shading', (c) => O.blockCss(ed, { backgroundColor: c ?? '' }), '#dbeafe'), paraBorders))], ['Paragraph window', () => openPara()]),
    group('Styles', 'fonts', 4, [styleBox]),
    group('Editing', 'find', 1, [col(rb('find', 'Find', () => toggleFind(true), { key: 'Ctrl F', text: 'Find' }), rb('replace', 'Replace', () => toggleFind(true, true), { key: 'Ctrl H', text: 'Replace' }), selectMenu)]),
    group('Voice', 'mic', 2, [micBtn]));
  home.children[3]!.classList.add('grow');

  // -- insert
  const gridPicker = (anchor: HTMLElement) => {
    const lbl = h('div.mihead', 'Insert table'); const g = h('div.tgrid');
    const cells: HTMLElement[] = []; for (let r = 0; r < 8; r++) for (let c = 0; c < 10; c++) { const b = h('button.tc', { type: 'button', 'aria-label': `${r + 1} by ${c + 1}`, onmouseenter: () => { lbl.textContent = `${c + 1} x ${r + 1} table`; cells.forEach((x, i) => x.classList.toggle('on', Math.floor(i / 10) <= r && i % 10 <= c)); }, onclick: () => { closePop(); O.insertTable(ed, r + 1, c + 1); } }); cells.push(b); g.append(b); }
    const custom = () => { const c = numIn('4', 1, 20), r = numIn('5', 1, 200); modal('Insert table', h('div.row2', D.field('Columns', c), D.field('Rows', r)), [{ label: 'Cancel' }, { label: 'Insert', primary: true, run: () => O.insertTable(ed, clamp(+r.value, 1, 200), clamp(+c.value, 1, 20)) }]); };
    popover(anchor, h('div.tpick', lbl, g, h('hr'), h('button.mi', { type: 'button', onclick: custom }, icon('table', 18), h('span.milabel', 'Insert table...'))));
  };
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Math.round(v) || a));
  const numIn = (v: string, min: number, max: number) => h('input', { type: 'number', value: v, min: String(min), max: String(max) }) as HTMLInputElement;
  const tableBtn = arrow(rb('table', 'Table', () => gridPicker(tableBtn), { text: 'Table', big: true }));
  const insDate = () => O.insertHtml(ed, new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'long', year: 'numeric' }));
  const chartDialog = () => {
    let t = O.curCell(ed)?.closest('table') ?? body.querySelector('table');
    if (!t) { // start with sample numbers, like other editors do
      O.insertHtml(ed, `<table style="width: 100%"><tbody>${[['Month', 'Sales', 'Costs'], ['January', 40, 24], ['February', 55, 30], ['March', 48, 28], ['April', 70, 35]].map((r, i) => `<tr>${r.map((c) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join('')}</tbody></table><p><br></p>`);
      t = body.querySelector('table')!; toast('Sample numbers added. Change the table, then choose Chart again for a new chart.');
    }
    let kind: ChartKind = 'column'; const ttl = h('input', { type: 'text', value: 'Chart', maxLength: 80 }) as HTMLInputElement; const prev = h('img.chartprev', { alt: 'Chart preview' }) as HTMLImageElement;
    const data = O.tableToChartData(t as HTMLTableElement); const draw = () => { prev.src = chartUri(kind, data.labels, data.series, ttl.value); };
    const sel = h('select', { onchange: () => { kind = sel.value as ChartKind; draw(); } }, ...(['column', 'bar', 'line', 'pie'] as const).map((k) => h('option', { value: k }, { column: 'Columns', bar: 'Bars', line: 'Line', pie: 'Pie' }[k]))) as HTMLSelectElement; ttl.oninput = draw; draw();
    modal('Chart from table', h('div', h('div.row2', D.field('Type', sel), D.field('Title', ttl)), prev), [{ label: 'Cancel' }, { label: 'Insert chart', primary: true, run: () => { ed.restore(); O.insertHtml(ed, `<img src="${chartUri(kind, data.labels, data.series, ttl.value)}" alt="${ttl.value.replace(/"/g, '')}" width="560" style="max-width: 100%">`); } }]);
  };
  const putShape = (uri: string, name: string, w = 200) => O.insertHtml(ed, `<img src="${uri}" alt="${name.replace(/[<>"&]/g, '')}" width="${w}" data-shape="1" style="max-width: 100%">`);
  const pickPics = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { const f = Array.from(pickPics.files ?? []); pickPics.value = ''; void O.insertImageFiles(ed, f); } }) as HTMLInputElement;
  const stock = () => M.stockDialog((d, credit, alt) => O.insertHtml(ed, `<p style="text-align: center"><img src="${d}" alt="${alt.replace(/"/g, '')}" width="480" style="max-width: 100%"></p><p class="caption" style="text-align: center">${credit.replace(/[<>&]/g, '')}</p>`));
  const picWeb = () => ask('Picture from the web', 'Web address of the picture', '', (u) => O.insertImageUrl(ed, u), 'https://');
  const shapeMenu = (b: HTMLElement) => { let c = shapeColor; const g = h('div.shapepick'); const dark2 = (x: string) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(x.slice(i, i + 2), 16) * .65).toString(16).padStart(2, '0')).join('');
    const draw = () => g.replaceChildren(...SHAPES.map((s) => h('button.spick', { type: 'button', title: s.name, 'aria-label': s.name, onclick: () => { closePop(); putShape(shapeUri(s.id, c, dark2(c)), s.name); } }, h('img', { src: shapeUri(s.id, c, dark2(c)), alt: '', width: 33, height: 22 }))));
    const sw = h('div.swrow', ...['#2563eb', '#0891b2', '#16a34a', '#f59f00', '#e8590c', '#e03131', '#c2255c', '#6741d9', '#64748b', '#1e293b'].map((x) => h('button.sw', { type: 'button', 'aria-label': `Colour ${x}`, style: { background: x }, onclick: () => { c = shapeColor = x; draw(); } }))); draw();
    popover(b, h('div.lib', h('div.mihead', 'Shapes'), sw, g, h('button.mi', { type: 'button', onclick: () => { closePop(); D.shapeDialog(putShape); } }, icon('palette', 18), h('span.milabel', 'Own fill and outline colours...')))); };
  let shapeColor = '#2563eb';
  const shapesBtn = arrow(rb('shapes', 'Shapes', () => shapeMenu(shapesBtn), { text: 'Shapes', big: true }));
  const coverBtn = arrow(rb('cover', 'Cover page', () => popover(coverBtn, h('div.lib', h('div.mihead', 'Cover page'), h('div.covers', ...COVERS.map((c) => h('button.cov', { type: 'button', 'aria-label': `${c.name} cover`, onclick: () => { closePop(); const t = document.createElement('div'); t.innerHTML = coverHtml(c, doc.title, host.author === 'You' ? 'Your name' : host.author, doc.page.accent || '#2563eb'); body.prepend(...Array.from(t.childNodes)); scroller.scrollTop = 0; onInput(); } }, (() => { const p = h('span.covin'); p.innerHTML = coverHtml(c, 'Document title', 'Your name', doc.page.accent || '#2563eb'); return h('span.covbox', p); })(), h('small', c.name)))))), { text: 'Cover page' }));
  const PBR = '<div class="pb" contenteditable="false"></div><p><br></p>';
  const linkGo = () => D.linkDialog(getSelection()?.toString() ?? '', (u, t) => O.insertLink(ed, u, t));
  const hfGo = () => D.headerFooterDialog(doc.page, (hd, ft, n, first) => setPage((p) => { p.header = hd; p.footer = ft; p.pageNumbers = n; p.firstPlain = first; }));
  const pageNums = drop('pagenum', 'Page number', () => [{ label: 'Bottom of page', on: doc.page.pageNumbers, icon: 'pagenum', run: () => setPage((p) => { p.pageNumbers = true; }) }, { label: 'Remove page numbers', icon: 'x', run: () => setPage((p) => { p.pageNumbers = false; }) }], 'Page number');
  const callout = (bg: string, line: string, word: string) => () => O.insertHtml(ed, `<table class="callout" style="width: 100%"><tbody><tr><td style="background-color: ${bg}; border-left: 4px solid ${line}"><b>${word}</b><br>Type here</td></tr></tbody></table><p><br></p>`);
  const boxMenu = drop('textbox', 'Text box', () => [{ label: 'Plain box', icon: 'textbox', run: () => O.insertHtml(ed, '<table class="callout" style="width: 100%"><tbody><tr><td style="border: 1px solid #64748b">Type here</td></tr></tbody></table><p><br></p>') }, SEP, { label: 'Note', pic: chipc('#2563eb'), run: callout('#eff6ff', '#2563eb', 'Note') }, { label: 'Tip', pic: chipc('#2f9e44'), run: callout('#ebfbee', '#2f9e44', 'Tip') }, { label: 'Warning', pic: chipc('#f59f00'), run: callout('#fff9db', '#f59f00', 'Warning') }, { label: 'Important', pic: chipc('#e03131'), run: callout('#fff5f5', '#e03131', 'Important') }], 'Text box');
  const chipc = (c: string) => h('i.chipc', { style: { background: c } });
  const artMenu = arrow(rb('effects', 'Art text', () => popover(artMenu, h('div.lib', h('div.mihead', 'Art text'), h('div.libgrid.arts', ...ART_TEXT.map(([l, css]) => h('button.libtile', { type: 'button', title: l, 'aria-label': `Art text: ${l}`, onclick: () => { closePop(); ed.restore(); const r = O.selRange(ed); if (r && !r.collapsed) O.spanCss(ed, css); else { const s = document.createElement('span'); Object.assign(s.style, css, { fontSize: '36pt' }); s.textContent = 'Your text'; O.insertHtml(ed, `<p style="text-align: center">${s.outerHTML}</p><p><br></p>`); } } }, h('b', { style: { ...css, letterSpacing: '' } }, 'Aa')))))), { text: 'Art text' }));
  const dropCap = () => { ed.restore(); for (const b of O.selBlocks(ed)) { b.classList.toggle('dc'); if (!b.className) b.removeAttribute('class'); } ed.changed(); };
  const quickText = drop('quote', 'Quote, code and divider', () => [{ label: 'Quote', icon: 'quote', run: () => O.setBlockStyle(ed, 'quote') }, { label: 'Code block', icon: 'code', run: () => O.setBlockStyle(ed, 'code') }, { label: 'Divider line', icon: 'hr', run: () => O.insertHtml(ed, '<hr><p><br></p>') }, { label: 'Drop cap', icon: 'dropcap', run: dropCap }], 'Quick parts');
  const insert = h('div.rpanel',
    group('Pages', 'cover', 2, [col(coverBtn, rb('blank', 'Blank page', () => O.insertHtml(ed, PBR + PBR), { text: 'Blank page' }), rb('pagebreak', 'Page break', () => O.insertHtml(ed, PBR), { key: 'Ctrl Enter', text: 'Page break' }))]),
    group('Tables', 'table', 9, [tableBtn]),
    group('Illustrations', 'image', 7, [drop('image', 'Pictures', () => [{ label: 'This device...', icon: 'image', run: () => pickPics.click() }, { label: 'Online pictures (free)...', icon: 'web', run: stock }, { label: 'From a web address...', icon: 'link', run: picWeb }, { label: 'From MeePic, MeeDraw...', icon: 'image', run: () => meeAssets((html) => O.insertHtml(ed, html)) }], 'Pictures', true), shapesBtn,
      col(rb('icons', 'Icons', () => M.iconsDialog((u, n) => putShape(u, n, 64)), { text: 'Icons' }), rb('art', 'Illustrations', () => M.artDialog((u, n) => putShape(u, n, 320)), { text: 'Illustrations' }), rb('draw', 'Draw with your finger or mouse', () => M.drawDialog((u, w) => putShape(u, 'Drawing', w)), { text: 'Drawing' })),
      rb('diagram', 'Diagram: steps, cycle, pyramid, organisation, timeline', () => diagramDialog((u, n) => putShape(u, n, 600)), { text: 'Diagram', big: true }), rb('chart', 'Chart from a table', chartDialog, { text: 'Chart', big: true })]),
    group('Links', 'link', 4, [col(rb('link', 'Link', linkGo, { key: 'Ctrl K', text: 'Link' }), rb('commentNew', 'New comment', () => addCommentFlow(), { key: 'Ctrl Alt M', text: 'Comment' }), rb('footnote', 'Footnote', () => footGo(), { key: 'Ctrl Alt F', text: 'Footnote' }))]),
    group('Header and footer', 'header', 3, [col(rb('header', 'Header', hfGo, { text: 'Header' }), rb('footer', 'Footer', hfGo, { text: 'Footer' }), pageNums)]),
    group('Text', 'textbox', 5, [col(boxMenu, artMenu, quickText), col(rb('dropcap', 'Drop cap on this paragraph', dropCap, { text: 'Drop cap' }), rb('calendar', "Today's date", insDate, { text: 'Date' }), rb('hr', 'Divider line', () => O.insertHtml(ed, '<hr><p><br></p>'), { text: 'Line' }))]),
    group('Symbols', 'omega', 6, [col(rb('equation', 'Equation', () => D.equationDialog('', (html) => O.insertInline(ed, html)), { text: 'Equation' }), rb('omega', 'Symbols', () => D.charDialog('symbol', (s) => O.insertHtml(ed, s)), { text: 'Symbol' }), rb('smile', 'Emoji', () => D.charDialog('emoji', (s) => O.insertHtml(ed, s)), { text: 'Emoji' }))]));
  const footGo = () => ask('Footnote', 'Note', '', (t) => O.insertFootnote(ed, t), 'Text of the footnote');

  // -- design
  function setPage(f: (p: DocRec['page']) => void) { f(doc.page); applyPage(); onInput(); }
  const useTheme = (t: (typeof THEMES)[number]) => setPage((p) => { p.font = t.font; p.headFont = t.head; p.accent = t.accent; p.color = t.color; if (t.size) p.fontSize = t.size; });
  const themeTiles = () => THEMES.map((t) => h('button.ttile', { type: 'button', title: `${t.name} theme`, 'aria-label': `${t.name} theme`, 'data-theme-name': t.name, style: { background: t.color, color: isDark(t.color) ? '#e9ecef' : '#334155' }, onmousedown: (e: Event) => e.preventDefault(), onclick: () => { closePop(); useTheme(t); } }, h('b', { style: { fontFamily: fontStack(t.head), color: t.accent } }, 'Title'), h('span', { style: { fontFamily: fontStack(t.font) } }, t.name), h('i', { style: { background: t.accent } })));
  const themeGal = h('div.gallery.themes', ...themeTiles()), themeMore = h('button.gexp', { type: 'button', title: 'All themes', 'aria-label': 'All themes', 'aria-haspopup': 'true', onmousedown: (e: Event) => e.preventDefault(), onclick: () => popover(themeBox, h('div.gall', h('div.mihead', 'Themes'), h('div.gallgrid.t', ...themeTiles()))) }, icon('expand', 14)), themeBox = h('div.gbox', themeGal, themeMore);
  const markTheme = () => themeGal.querySelectorAll<HTMLElement>('.ttile').forEach((b) => { const t = THEMES.find((x) => x.name === b.dataset.themeName)!, p = doc.page; b.classList.toggle('on', t.font === p.font && t.head === p.headFont && t.accent === p.accent && t.color === p.color); });
  const accentBtn = arrow(rb('palette', 'Heading colour', () => popover(accentBtn, colorPanel((c) => { closePop(); setPage((p) => { p.accent = c ?? ''; }); }, 'Heading colour')), { text: 'Colours', big: true }));
  const pairs: [string, string][] = [['Calibri', 'Calibri'], ['Cambria', 'Calibri'], ['Georgia', 'Arial'], ['Playfair Display', 'Lato'], ['Montserrat', 'Open Sans'], ['Poppins', 'Inter'], ['Oswald', 'Source Sans 3'], ['Lora', 'Lora'], ['Times New Roman', 'Times New Roman'], ['Space Grotesk', 'DM Sans']];
  const pairBtn = drop('fonts', 'Heading and text fonts', () => pairs.map(([a, b]) => ({ label: a === b ? a : `${a} with ${b}`, pic: h('span.artsample', { style: { fontFamily: fontStack(a) } }, 'Aa'), on: doc.page.headFont === a && doc.page.font === b, run: () => setPage((p) => { p.headFont = a; p.font = b; }) })), 'Fonts', true);
  const spaceBtn = drop('spacing', 'Paragraph spacing for the whole document', () => ([['No paragraph space', 1, 0], ['Compact', 1, 4], ['Tight', 1.15, 6], ['Normal', 1.15, 8], ['Open', 1.3, 10], ['Relaxed', 1.5, 10], ['Double', 2, 8]] as [string, number, number][]).map(([l, a, b]) => ({ label: l, hint: `${a} / ${b} pt`, on: doc.page.lineHeight === a && doc.page.paraGap === b, run: () => setPage((p) => { p.lineHeight = a; p.paraGap = b; }) })), 'Paragraph spacing', true);
  const defaultsGo = () => { const lh = h('input', { type: 'number', step: '0.05', min: '0.8', max: '4', value: String(doc.page.lineHeight) }) as HTMLInputElement, pg = numIn(String(doc.page.paraGap), 0, 72), fs = numIn(String(doc.page.fontSize), 6, 72), ff = h('select', ...FONTS.map((f) => h('option', { value: f, selected: f === doc.page.font }, f))) as HTMLSelectElement; modal('Document defaults', h('div', D.field('Font', ff), h('div.row3', D.field('Size (pt)', fs), D.field('Line spacing', lh), D.field('Space after (pt)', pg))), [{ label: 'Cancel' }, { label: 'Apply', primary: true, run: () => setPage((p) => { p.font = ff.value; p.fontSize = +fs.value || 11; p.lineHeight = +lh.value || 1.15; p.paraGap = Math.max(0, +pg.value || 0); }) }]); };
  const wmBtn = drop('watermark', 'Watermark', () => [...['DRAFT', 'CONFIDENTIAL', 'DO NOT COPY', 'SAMPLE', 'URGENT'].map((w) => ({ label: w, on: doc.page.watermark === w, run: () => setPage((p) => { p.watermark = w; }) })), SEP, { label: 'Own text...', icon: 'watermark', run: () => ask('Watermark', 'Text across every page', doc.page.watermark, (t) => setPage((p) => { p.watermark = t.slice(0, 40); }), 'DRAFT') }, { label: 'Remove watermark', icon: 'x', run: () => setPage((p) => { p.watermark = ''; }) }], 'Watermark', true);
  const pcolor = arrow(rb('pagecolor', 'Page colour', () => popover(pcolor, colorPanel((c) => { closePop(); setPage((p) => { p.color = c ?? '#ffffff'; }); }, 'Page colour')), { text: 'Page colour', big: true }));
  const design = h('div.rpanel',
    group('Themes', 'themes', 1, [themeBox]),
    group('Formatting', 'fonts', 3, [accentBtn, pairBtn, spaceBtn, rb('defaults', 'Default font, size and spacing', defaultsGo, { text: 'Set defaults', big: true })]),
    group('Page background', 'pagecolor', 4, [wmBtn, pcolor, rb('pageborder', 'Page border', () => setPage((p) => { p.border = !p.border; }), { text: 'Page border', big: true, active: () => doc.page.border })]));
  design.children[0]!.classList.add('grow');

  // -- layout
  const marginPic = (v: number[]) => { const k = 3.2, s = h('i.mpic'); s.append(h('b', { style: { inset: v.map((x) => `${x * k}px`).join(' ') } })); return s; };
  const same = (a: number[], m: DocRec['page']['margin']) => a[0] === m.t && a[1] === m.r && a[2] === m.b && a[3] === m.l;
  const pageGo = () => D.pageDialog(doc.page, (n) => { doc.page = n; applyPage(); onInput(); });
  const marginMenu = drop('margins', 'Margins', () => [...Object.entries(MARGINS).map(([k, v]) => ({ label: k, pic: marginPic(v), hint: `top ${v[0]} cm, side ${v[1]} cm`, on: same(v, doc.page.margin), run: () => setPage((p) => { [p.margin.t, p.margin.r, p.margin.b, p.margin.l] = v; }) })), SEP, { label: 'Own margins...', icon: 'margins', run: pageGo }], 'Margins', true);
  const orientMenu = drop('orient', 'Orientation', () => [{ label: 'Portrait', icon: 'blank', on: !doc.page.landscape, run: () => setPage((p) => { p.landscape = false; }) }, { label: 'Landscape', icon: 'orient', on: doc.page.landscape, run: () => setPage((p) => { p.landscape = true; }) }], 'Orientation', true);
  const sizeMenu = drop('size', 'Paper size', () => [...(Object.entries(PSIZES) as [DocRec['page']['size'], number[]][]).map(([k, [w, hh]]) => ({ label: k, icon: 'blank', hint: `${w} x ${hh} cm`, on: doc.page.size === k, run: () => setPage((p) => { p.size = k; }) })), SEP, { label: 'More page choices...', run: pageGo }], 'Size', true);
  const colsMenu = drop('columns', 'Columns', () => [1, 2, 3].map((n) => ({ label: ['One', 'Two', 'Three'][n - 1]!, icon: n === 1 ? 'files' : 'columns', on: doc.page.cols === n, run: () => setPage((p) => { p.cols = n; }) })), 'Columns', true);
  type Spin = { el: HTMLElement; sync(b?: HTMLElement): void };
  const spin = (ic: string, label: string, text: string, unit: string, by: number, prop: 'marginLeft' | 'marginRight' | 'marginTop' | 'marginBottom', px: number): Spin => {
    const i = h('input', { type: 'text', inputMode: 'decimal', 'aria-label': label, value: `0 ${unit}` }) as HTMLInputElement;
    const set = (v: number) => { v = Math.max(0, Math.min(unit === 'cm' ? 15 : 200, Math.round(v * 100) / 100)); O.setBlockCss(ed, prop, unit === 'cm' ? `${Math.round(v * 283.465) / 10}pt` : `${v}pt`); i.value = `${v} ${unit}`; };
    const go = () => set(parseFloat(i.value) || 0); i.onchange = go; i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); ed.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); set((parseFloat(i.value) || 0) + by); } if (e.key === 'ArrowDown') { e.preventDefault(); set((parseFloat(i.value) || 0) - by); } };
    const st = (d: number, l: string) => h('button', { type: 'button', 'aria-label': `${label} ${l}`, onmousedown: (e: Event) => e.preventDefault(), onclick: () => set((parseFloat(i.value) || 0) + d) }, icon(d > 0 ? 'up' : 'chevron', 9));
    return { el: h('label.spin', { title: label }, icon(ic, 18), h('span.rbl', text), h('span.combo.spinbox', i, h('span.spinbtns', st(by, 'up'), st(-by, 'down')))), sync: (b) => { if (document.activeElement !== i) i.value = `${b ? Math.round(((parseFloat(getComputedStyle(b)[prop]) || 0) / px) * 10) / 10 : 0} ${unit}`; } };
  };
  const spins = [spin('indent', 'Indent on the left', 'Left', 'cm', .5, 'marginLeft', PX), spin('outdent', 'Indent on the right', 'Right', 'cm', .5, 'marginRight', PX), spin('prev', 'Space before the paragraph', 'Before', 'pt', 6, 'marginTop', 4 / 3), spin('next', 'Space after the paragraph', 'After', 'pt', 6, 'marginBottom', 4 / 3)];
  const layout = h('div.rpanel',
    group('Page setup', 'margins', 4, [marginMenu, orientMenu, sizeMenu, colsMenu, col(rb('pagebreak', 'Page break', () => O.insertHtml(ed, PBR), { key: 'Ctrl Enter', text: 'Page break' }), rb('header', 'Header, footer and page numbers', hfGo, { text: 'Header and footer' }), rb('ruler', 'Ruler', () => toggleRuler(), { text: 'Ruler', active: () => !ruler.hidden }))], ['Page setup window', pageGo]),
    group('Paragraph', 'indent', 3, [h('div.rcol.head', h('span.colhd', 'Indent'), spins[0]!.el, spins[1]!.el), h('div.rcol.head', h('span.colhd', 'Spacing'), spins[2]!.el, spins[3]!.el)], ['Paragraph window', () => openPara()]),
    group('Direction', 'ltr', 1, [rb('ltr', 'Left to right', () => O.setDirection(ed, 'ltr'), { text: 'Left to right', big: true }), rb('rtl', 'Right to left', () => O.setDirection(ed, 'rtl'), { text: 'Right to left', big: true })]));

  // -- references
  const captionGo = () => { const k = h('select', ...['Figure', 'Table', 'Equation'].map((x) => h('option', { value: x }, x))) as HTMLSelectElement, t = h('input', { type: 'text', placeholder: 'What it shows' }) as HTMLInputElement; modal('Insert caption', h('div', D.field('Label', k), D.field('Caption', t)), [{ label: 'Cancel' }, { label: 'Insert', primary: true, run: () => O.insertCaption(ed, k.value, t.value.trim()) }]); };
  const citeGo = () => { const f = (['Author', 'Title', 'Year', 'Publisher or website'] as const).map((l) => [l, h('input', { type: 'text' }) as HTMLInputElement] as const); modal('Insert citation', h('div', ...f.map(([l, i]) => D.field(l, i)), h('p.hint', 'Then use List of sources to add them all at the end.')), [{ label: 'Cancel' }, { label: 'Insert', primary: true, run: () => { if (!f[0]![1].value.trim() && !f[1]![1].value.trim()) { toast('Type an author or a title.', 'err'); return false; } O.insertCitation(ed, f.map(([, i]) => i.value.trim().replace(/\|/g, '/'))); } }]); };
  const references = h('div.rpanel',
    group('Table of contents', 'toc', 4, [rb('toc', 'Table of contents from your headings', () => O.insertToc(ed), { text: 'Table of contents', big: true }), rb('refresh', 'Update the table of contents', () => { if (!body.querySelector('.toc')) { toast('Add a table of contents first.', 'err'); return; } O.updateToc(ed); toast('Table of contents updated.'); }, { text: 'Update table', big: true })]),
    group('Footnotes', 'footnote', 3, [rb('footnote', 'Insert footnote', footGo, { key: 'Ctrl Alt F', text: 'Insert footnote', big: true }), rb('notes', 'Numbered list of all footnotes', () => O.insertNotesList(ed), { text: 'List of notes', big: true })]),
    group('Citations', 'cite', 2, [rb('cite', 'Insert citation', citeGo, { text: 'Insert citation', big: true }), rb('biblio', 'List of sources', () => O.insertBibliography(ed), { text: 'List of sources', big: true })]),
    group('Captions', 'caption', 1, [rb('caption', 'Insert caption', captionGo, { text: 'Insert caption', big: true }), rb('xref', 'Cross reference to a heading, figure or table', () => xrefGo(), { text: 'Cross reference', big: true }), rb('link', 'Link', linkGo, { key: 'Ctrl K', text: 'Link', big: true })]));
  const xrefGo = () => {
    const t = Array.from(body.querySelectorAll<HTMLElement>('h1,h2,h3,h4,p.caption')).filter((x) => x.textContent!.trim()); if (!t.length) { toast('Add a heading or a caption first.', 'err'); return; }
    const short = (x: HTMLElement) => (x.matches('.caption') ? /^\S+ \d+/.exec(x.textContent!.trim())?.[0] : null) ?? x.textContent!.trim();
    const pick = h('select', { size: Math.min(10, Math.max(4, t.length)), class: 'xlist' }, ...t.map((x, i) => h('option', { value: String(i), selected: i === 0 }, x.textContent!.trim().slice(0, 90)))) as HTMLSelectElement, kind = h('select', h('option', { value: 'text' }, 'Its name'), h('option', { value: 'page' }, 'Its page number')) as HTMLSelectElement;
    modal('Cross reference', h('div', D.field('Point to', pick), D.field('Show', kind), h('p.hint', 'Ctrl and click jumps there. Use Update table to refresh page numbers.')), [{ label: 'Cancel' }, { label: 'Insert', primary: true, run: () => { const x = t[+pick.value]!; if (!x.id) x.id = 'x' + Math.random().toString(36).slice(2, 9); O.insertInline(ed, `<a href="#${x.id}"${kind.value === 'page' ? ' data-n="page"' : ''}>${(kind.value === 'page' ? `page ${pageOf(x)}` : short(x)).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a>`); } }]);
  };

  // -- letters for many people (mail merge)
  const list = () => { if (!doc.merge) toast('Choose a list of people first.', 'err'); return doc.merge; };
  const listGo = () => {
    const box = h('textarea', { rows: 9, placeholder: 'Name, City\nAsha, Pune\nRavi, Goa', value: doc.merge ? [doc.merge.cols, ...doc.merge.rows].map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(', ')).join('\n') : '' }) as HTMLTextAreaElement;
    const file = h('input', { type: 'file', accept: '.csv,.tsv,.txt', hidden: true, onchange: async () => { const f = file.files?.[0]; if (f) box.value = await f.text(); } }) as HTMLInputElement;
    modal('List of people', h('div', D.field('Paste cells from Excel or Google Sheets, or type them with commas. The first line is the column names.', box), file, h('button.btn.ghost.sm', { type: 'button', onclick: () => file.click() }, 'Open a CSV file')), [{ label: 'Cancel' }, { label: 'Use this list', primary: true, run: () => { const l = readList(box.value); if (!l) { toast('Add a line of column names and at least one person.', 'err'); return false; } doc.merge = l; save(); toast(`${l.rows.length} ${l.rows.length === 1 ? 'person' : 'people'} in the list. Now insert fields.`); return true; } }], { wide: true });
  };
  const previewGo = () => {
    const l = list(); if (!l) return; let i = 0; const page = h('div.sheet.mpreview'), where = h('span.fcount');
    const draw = () => { page.innerHTML = fillFields(serialize(), l, l.rows[i]!); page.style.fontFamily = fontStack(doc.page.font); where.textContent = `${i + 1} of ${l.rows.length}`; };
    const go2 = (d: number) => { i = (i + d + l.rows.length) % l.rows.length; draw(); }; draw();
    modal('Preview letters', h('div', h('div.findrow', h('button.btn.sm.ghost', { type: 'button', onclick: () => go2(-1) }, 'Previous'), where, h('button.btn.sm.ghost', { type: 'button', onclick: () => go2(1) }, 'Next')), page), [{ label: 'Close', primary: true }], { wide: true });
  };
  const finishGo = () => { const l = list(); if (!l) return; if (!/\u00ab[^\u00bb<]+\u00bb/.test(body.innerHTML)) { toast('Insert a field first, for example the name.', 'err'); return; } void commit().then(() => host.openHtml(`${doc.title} (${l.rows.length} letters)`, mergeAll(serialize(), l), doc.page)); };
  const mailings = h('div.rpanel',
    group('List', 'people', 4, [rb('people', 'Choose the list of people', listGo, { text: 'Choose list', big: true })]),
    group('Fields', 'field', 3, [drop('field', 'Insert a field from the list', () => { const l = doc.merge; return l ? l.cols.map((c) => ({ label: c, hint: (l.rows[0]?.[l.cols.indexOf(c)] ?? '').slice(0, 24), run: () => O.insertInline(ed, `\u00ab${c.replace(/&/g, '&amp;').replace(/</g, '&lt;')}\u00bb`) })) : [{ label: 'Choose a list first...', icon: 'people', run: listGo }]; }, 'Insert field', true)]),
    group('Finish', 'letters', 2, [rb('eye2', 'Preview each letter', previewGo, { text: 'Preview letters', big: true }), rb('letters', 'Make one document with a letter for each person', finishGo, { text: 'Make all letters', big: true })]));

  // -- compare with another file
  const cmpFile = h('input', { type: 'file', accept: IMPORT_ACCEPT, hidden: true, onchange: async () => {
    const f = cmpFile.files?.[0]; cmpFile.value = ''; if (!f) return;
    try { const o = await importFile(f); const mine = serialize(); modal('Compare', h('div', h('p', `Which is the newer version?`)), [{ label: `"${o.title.slice(0, 40)}" is newer`, run: () => show(mine, o.html) }, { label: 'This document is newer', primary: true, run: () => show(o.html, mine) }]);
      const show = (a: string, b: string) => void commit().then(() => host.openHtml(`${doc.title} compared`, compareHtml(a, b, host.author), doc.page)); } catch (e) { toast((e as Error).message || 'Could not open that file.', 'err'); }
  } }) as HTMLInputElement;

  // -- review
  const suggestBtn = arrow(rb('suggest', 'Track changes', () => menu(suggestBtn, [{ label: 'Edit directly', on: !doc.suggest, run: () => setMode('edit') }, { label: 'Suggest changes', on: !!doc.suggest, run: () => setMode('suggest') }]), { text: 'Track changes', big: true, active: () => !!doc.suggest }));
  let spellOn = localStorage.getItem('meedoc.spell') !== '0';
  const spellBtn = rb('spell', 'Spell check as you type', () => { spellOn = !spellOn; localStorage.setItem('meedoc.spell', spellOn ? '1' : '0'); respell(); body.blur(); body.focus(); refreshActive(panels); toast(spellOn ? 'Spell check on.' : 'Spell check off.'); }, { text: 'Spelling', big: true, active: () => spellOn });
  const hop = (css: string, d: number, none: string) => { const all = Array.from(body.querySelectorAll<HTMLElement>(css)); if (!all.length) { toast(none); return; } const at = saved ? all.findIndex((n) => n.contains(saved!.startContainer)) : -1; const n = all[at < 0 ? (d > 0 ? 0 : all.length - 1) : (at + d + all.length) % all.length]!; const r = document.createRange(); r.selectNodeContents(n); body.focus({ preventScroll: true }); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); n.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  const here = (css: string) => { const n = (O.selRange(ed) ?? saved)?.startContainer; return ((n?.nodeType === 1 ? n as HTMLElement : n?.parentElement)?.closest(css) ?? null) as HTMLElement | null; };
  const delComment = () => { const c = here('.cm'); if (!c) { toast('Click inside the commented words first.', 'err'); return; } O.removeComment(ed, c.dataset.id!); };
  const CH = 'ins[data-by],del[data-by]';
  const resolve = (ok: boolean) => (b: HTMLElement) => menu(b, [{ label: ok ? 'Accept this change' : 'Reject this change', run: () => { const c = here(CH); if (!c) { toast('Click inside a change first, or use Next.', 'err'); return; } O.resolveChanges(ed, ok, c); } }, { label: ok ? 'Accept all changes' : 'Reject all changes', run: () => { const n = O.hasChanges(ed); O.resolveChanges(ed, ok); toast(n ? `${ok ? 'Accepted' : 'Rejected'} ${n} change${n > 1 ? 's' : ''}.` : 'There are no changes.'); } }]);
  const accBtn = arrow(rb('accept', 'Accept changes', () => resolve(true)(accBtn), { text: 'Accept', big: true })), rejBtn = arrow(rb('reject', 'Reject changes', () => resolve(false)(rejBtn), { text: 'Reject', big: true }));
  const review = h('div.rpanel',
    group('Proofing', 'spell', 6, [spellBtn, rb('proof', 'Check writing: spelling slips, repeated words, long sentences', () => setSide('check'), { text: 'Check writing', big: true, active: () => side === 'check' }), rb('count', 'Word count', () => D.countDialog(body.innerText, getSelection()?.toString() ?? ''), { text: 'Word count', big: true })]),
    group('Speech', 'speaker', 2, [rb('speaker', 'Read aloud (selection or whole document)', () => O.speakSelection(ed, speech()), { text: 'Read aloud', big: true })]),
    group('Language', 'globe', 1, [drop('globe', 'Language for spelling, dictation and read aloud', () => LANGS.map(([c, n]) => ({ label: n, on: doc.page.lang === c, run: () => setPage((p) => { p.lang = c; }) })), 'Language', true)]),
    group('Comments', 'comment', 5, [rb('commentNew', 'New comment', () => addCommentFlow(), { key: 'Ctrl Alt M', text: 'New comment', big: true }), rb('commentX', 'Delete this comment', delComment, { text: 'Delete', big: true }), col(rb('prev', 'Previous comment', () => hop('.cm', -1, 'There are no comments.'), { text: 'Previous' }), rb('next', 'Next comment', () => hop('.cm', 1, 'There are no comments.'), { text: 'Next' }), rb('comment', 'Show comments', () => setSide('comments'), { text: 'Show comments', active: () => side === 'comments' }))]),
    group('Changes', 'suggest', 4, [suggestBtn, accBtn, rejBtn, col(rb('prev', 'Previous change', () => hop(CH, -1, 'There are no changes.'), { text: 'Previous' }), rb('next', 'Next change', () => hop(CH, 1, 'There are no changes.'), { text: 'Next' }), rb('outline', 'Changes panel', () => setSide(side === 'changes' ? 'none' : 'changes'), { text: 'Changes panel', active: () => side === 'changes' }))]),
    group('Compare', 'compare', 2, [rb('compare', 'Compare this document with another file', () => cmpFile.click(), { text: 'Compare', big: true })]),
    group('Protect', 'lock', 3, [rb('lock', 'View only: nobody can type until you turn it off', () => setMode(body.isContentEditable ? 'view' : 'edit'), { text: 'View only', big: true, active: () => !body.isContentEditable })]));

  // -- view
  const zoomBy = (d: number) => { zoomMode = Math.max(.3, Math.min(3, Math.round((zoomNow() + d) * 10) / 10)); doZoom(); };
  const zoomTo = (z: 'fit' | 'page' | number) => () => { zoomMode = z; doZoom(); };
  const setWeb = (on: boolean) => { paper.classList.toggle('web', on); applyPage(); refreshActive(panels); };
  const toggleRuler = () => { ruler.hidden = !ruler.hidden; localStorage.setItem('meedoc.ruler', ruler.hidden ? '0' : '1'); refreshActive(panels); };
  const view = h('div.rpanel',
    group('Views', 'printview', 5, [rb('printview', 'Page view', () => setWeb(false), { text: 'Page view', big: true, active: () => !paper.classList.contains('web') }), rb('webview', 'Web view: one long page without breaks', () => setWeb(true), { text: 'Web view', big: true, active: () => paper.classList.contains('web') })]),
    group('Immersive', 'focus', 2, [rb('focus', 'Focus: hide everything but the page (Esc to leave)', () => setFocus(true), { text: 'Focus', big: true }), rb('typewriter', 'Typewriter: keep the line you type in the middle', () => { root.classList.toggle('typewriter'); refreshActive(panels); }, { text: 'Typewriter', big: true, active: () => root.classList.contains('typewriter') })]),
    group('Show', 'outline', 3, [col(rb('ruler', 'Ruler', toggleRuler, { text: 'Ruler', active: () => !ruler.hidden }), rb('outline', 'Outline of headings', () => setSide('outline'), { text: 'Outline', active: () => side === 'outline' }), rb('marks', 'Paragraph marks', () => marksBtn.click(), { text: 'Paragraph marks', active: () => paper.classList.contains('marks') })), rb('history', 'Version history', () => setSide('history'), { text: 'Version history', big: true, active: () => side === 'history' })]),
    group('Zoom', 'zoom', 4, [drop('zoom', 'Zoom', () => [.5, .75, 1, 1.25, 1.5, 2].map((z) => ({ label: `${z * 100}%`, on: Math.abs(zoomNow() - z) < .005, run: zoomTo(z) })), 'Zoom', true), rb('zoom100', 'Actual size', zoomTo(1), { text: '100%', big: true }), col(rb('onepage', 'Fit one whole page', zoomTo('page'), { text: 'One page', active: () => zoomMode === 'page' }), rb('pagewidth', 'Fit the page width', zoomTo('fit'), { text: 'Page width', active: () => zoomMode === 'fit' }))]),
    group('Appearance', 'moon', 1, [rb('moon', 'Light or dark mode', () => host.theme(), { text: 'Light or dark', big: true, active: () => document.documentElement.dataset.theme === 'dark' })]));

  const help = h('div.rpanel',
    group('Help', 'keyboard', 3, [rb('command', 'Search every command', () => palette(), { key: 'Ctrl Shift P', text: 'Search commands', big: true }), rb('keyboard', 'Keyboard shortcuts', () => D.shortcutsDialog(), { key: 'Ctrl /', text: 'Keyboard shortcuts', big: true })]),
    group('File', 'files', 2, [rb('files', 'File formats MeeDoc can save', () => exportMenu(), { text: 'File formats', big: true }), rb('history', 'Version history', () => setSide('history'), { text: 'Version history', big: true })]),
    group('Contact', 'mail', 1, [rb('mail', 'Write to meedoc@meeket.in', () => { location.href = 'mailto:meedoc@meeket.in?subject=MeeDoc'; }, { text: 'Contact support', big: true }), rb('lock', 'Privacy policy', () => window.open('/privacy', '_blank', 'noopener'), { text: 'Privacy', big: true })]));

  // -- table (shown while the cursor is in a table)
  const TO = (op: string) => () => O.tableOp(ed, op);
  const tStyle = (k: string) => { const s = O.TABLE_STYLES[k]!; const c = (r: number) => (r === 0 ? s.head || '#f1f5f9' : r % 2 === 0 && s.band ? s.band : '#ffffff'); return h('button.tstile', { type: 'button', title: `${k[0]!.toUpperCase() + k.slice(1)} table style`, 'aria-label': `${k} table style`, onmousedown: (e: Event) => e.preventDefault(), onclick: () => { closePop(); O.applyTableStyle(ed, k); } }, ...[0, 1, 2, 3, 4].map((r) => h('i', { style: { background: c(r) } }, ...[0, 1, 2, 3].map(() => h('b', { style: { background: r === 0 && s.head ? '#ffffff' : '#94a3b8' } }))))); };
  const tsGal = h('div.gallery.tstyles', ...Object.keys(O.TABLE_STYLES).map(tStyle)), tsBox: HTMLElement = h('div.gbox', tsGal, h('button.gexp', { type: 'button', title: 'All table styles', 'aria-label': 'All table styles', 'aria-haspopup': 'true', onmousedown: (e: Event) => e.preventDefault(), onclick: () => popover(tsBox, h('div.gall', h('div.gallgrid.ts', ...Object.keys(O.TABLE_STYLES).map(tStyle)))) }, icon('expand', 14)));
  const shadeBtn = arrow(rb('shading', 'Cell shading', () => popover(shadeBtn, colorPanel((c) => { closePop(); O.cellColor(ed, c); }, 'Cell shading')), { text: 'Shading' }));
  const tbl = h('div.rpanel',
    group('Table styles', 'table', 1, [tsBox, col(shadeBtn, drop('borders', 'Table borders', () => [{ label: 'All borders', run: () => O.tableBorders(ed, '1px solid #475569') }, { label: 'Light borders', run: () => O.tableBorders(ed, null) }, { label: 'Thick borders', run: () => O.tableBorders(ed, '2px solid #0f172a') }, { label: 'No borders', run: () => O.tableBorders(ed, '1px solid transparent') }], 'Borders'), rb('headerRow', 'Header row on or off', TO('header'), { text: 'Header row' }))]),
    group('Rows and columns', 'rowBelow', 6, [drop('delTable', 'Delete', () => [{ label: 'Delete row', icon: 'trash', run: TO('delRow') }, { label: 'Delete column', icon: 'trash', run: TO('delCol') }, { label: 'Delete table', icon: 'delTable', run: TO('delTable') }], 'Delete', true), rb('rowAbove', 'Insert row above', TO('rowAbove'), { text: 'Insert above', big: true }), rb('rowBelow', 'Insert row below', TO('rowBelow'), { text: 'Insert below', big: true }), rb('colLeft', 'Insert column left', TO('colLeft'), { text: 'Insert left', big: true }), rb('colRight', 'Insert column right', TO('colRight'), { text: 'Insert right', big: true })]),
    group('Merge', 'mergeR', 4, [col(rb('mergeR', 'Merge with the cell on the right', TO('mergeRight'), { text: 'Merge right' }), rb('mergeD', 'Merge with the cell below', TO('mergeDown'), { text: 'Merge down' }), rb('split', 'Split merged cell', TO('split'), { text: 'Split cell' }))]),
    group('Alignment', 'vMid', 3, [rows(row(rb('vTop', 'Top of the cell', () => O.cellValign(ed, 'top')), rb('vMid', 'Middle of the cell', () => O.cellValign(ed, 'middle')), rb('vBot', 'Bottom of the cell', () => O.cellValign(ed, 'bottom'))), row(rb('alignL', 'Align left', X('justifyLeft'), { active: act('justifyLeft') }), rb('alignC', 'Centre', X('justifyCenter'), { active: act('justifyCenter') }), rb('alignR', 'Align right', X('justifyRight'), { active: act('justifyRight') })))]),
    group('Data', 'chart', 2, [col(drop('sortaz', 'Sort by this column', () => [{ label: 'A to Z, smallest first', run: () => O.sortTable(ed, false) }, { label: 'Z to A, largest first', run: () => O.sortTable(ed, true) }], 'Sort'), rb('sum', 'Add up the numbers above this cell', () => O.sumColumn(ed), { text: 'Sum above' }), rb('chart', 'Chart from this table', chartDialog, { text: 'Chart' }))]));

  tbl.children[0]!.classList.add('grow');

  // -- picture (shown while a picture is selected)
  const pic = (f: (i: HTMLImageElement) => void) => () => { const i = curImg; if (!i) return; f(i); onInput(); placeImgBar(); refreshActive(panels); };
  const picW = (w: number) => (i: HTMLImageElement) => { i.removeAttribute('height'); i.style.height = ''; i.setAttribute('width', String(Math.round(Math.max(16, Math.min(w, body.clientWidth))))); };
  const align = (ic: string, l: string, how: Parameters<typeof O.imgAlign>[1], text?: string) => rb(ic, l, pic((i) => O.imgAlign(i, how)), { text });
  const altGo = () => { const i = curImg; if (i) ask('Picture description', 'Describe the picture for people who cannot see it', i.alt, (t) => { i.alt = t; onInput(); }, '', true); };
  const swapPic = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = swapPic.files?.[0]; swapPic.value = ''; const i = curImg; if (!f || !i) return; try { i.src = await O.fileToImage(f); i.removeAttribute('height'); onInput(); setTimeout(placeImgBar, 60); } catch { toast('That picture could not be read.', 'err'); } } }) as HTMLInputElement;
  const pStyle = (l: string, css: Record<string, string>) => { const t = h('button.pstile', { type: 'button', title: l, 'aria-label': `${l} picture style`, onmousedown: (e: Event) => e.preventDefault(), onclick: () => { closePop(); pic((i) => { Object.assign(i.style, { borderRadius: '', boxShadow: '', border: '', padding: '' }, css); })(); } }, h('i', { style: Object.fromEntries(Object.entries(css).map(([k, v]) => [k, k === 'borderRadius' && v !== '50%' ? '5px' : v])) })); return t; };
  const PST: [string, Record<string, string>][] = [['Plain', {}], ['Rounded', { borderRadius: '14px' }], ['Shadow', { boxShadow: '0 6px 18px rgba(15,23,42,.35)' }], ['Thin frame', { border: '1px solid #475569' }], ['White frame', { border: '6px solid #ffffff', boxShadow: '0 2px 10px rgba(15,23,42,.4)' }], ['Oval', { borderRadius: '50%' }], ['Dark frame', { border: '5px solid #1e293b' }]];
  const psBox: HTMLElement = h('div.gbox', h('div.gallery.pstyles', ...PST.map(([l, c]) => pStyle(l, c))), h('button.gexp', { type: 'button', title: 'All picture styles', 'aria-label': 'All picture styles', 'aria-haspopup': 'true', onmousedown: (e: Event) => e.preventDefault(), onclick: () => popover(psBox, h('div.gall', h('div.gallgrid.ps', ...PST.map(([l, c]) => pStyle(l, c))))) }, icon('expand', 14)));
  const pbBtn = arrow(rb('picBorder', 'Picture border', () => popover(pbBtn, colorPanel((c) => { closePop(); pic((i) => { i.style.border = c ? `2px solid ${c}` : ''; })(); }, 'Picture border')), { text: 'Border' }));
  const picture = h('div.rpanel',
    group('Adjust', 'image', 3, [rb('swap', 'Change picture', () => swapPic.click(), { text: 'Change picture', big: true }), rb('alt', 'Description for screen readers', altGo, { text: 'Alt text', big: true }), rb('trash', 'Delete picture', () => delPic(), { text: 'Delete', big: true })]),
    group('Picture styles', 'picStyle', 1, [psBox, col(pbBtn, rb('reset', 'Reset the look of the picture', pic((i) => { Object.assign(i.style, { borderRadius: '', boxShadow: '', border: '', padding: '' }); }), { text: 'Reset' }))]),
    group('Arrange', 'wrapL', 4, [col(align('imgInline', 'In line with the text', 'inline', 'In line'), align('wrapL', 'Text wraps on the right', 'wrapL', 'Wrap, left side'), align('wrapR', 'Text wraps on the left', 'wrapR', 'Wrap, right side')), col(align('imgLeft', 'On the left, by itself', 'left', 'Left'), align('imgCenter', 'In the centre, by itself', 'center', 'Centre'), align('imgRight', 'On the right, by itself', 'right', 'Right'))]),
    group('Size', 'autofit', 2, [col(...([['25% of the page', .25], ['50% of the page', .5], ['Full page width', 1]] as const).map(([l, k]) => rb('autofit', l, pic((i) => picW(body.clientWidth * k)(i)), { text: l })))]));

  picture.children[1]!.classList.add('grow');
  const tabs: [string, string, HTMLElement][] = [['home', 'Home', home], ['insert', 'Insert', insert], ['design', 'Design', design], ['layout', 'Layout', layout], ['references', 'References', references], ['mailings', 'Mailings', mailings], ['review', 'Review', review], ['view', 'View', view], ['help', 'Help', help], ['table', 'Table', tbl], ['picture', 'Picture', picture]];
  let tab = 'home', inTable = false;
  const tabBar = h('div.rtabs', { role: 'tablist', 'aria-label': 'Ribbon tabs' }), panels = h('div.rpanels', { role: 'tabpanel' });
  const ctxOn = (k: string) => (k === 'table' ? inTable : k === 'picture' ? !!curImg : true);
  const foldRibbon = (on: boolean) => { root.classList.toggle('tabsonly', on); localStorage.setItem('meedoc.ribbon', on ? '0' : '1'); foldBtn.title = on ? 'Show the ribbon' : 'Hide the ribbon'; foldBtn.setAttribute('aria-label', foldBtn.title); if (!on) fit(panels.firstElementChild as HTMLElement); };
  const foldBtn = h('button.foldbtn', { type: 'button', title: 'Hide the ribbon', 'aria-label': 'Hide the ribbon', onclick: () => foldRibbon(!root.classList.contains('tabsonly')) }, icon('up', 14));
  const showTab = (k: string) => { tab = k; if (root.classList.contains('tabsonly')) foldRibbon(false); drawTabs(); };
  const drawTabs = () => {
    if (!ctxOn(tab)) tab = 'home';
    tabBar.replaceChildren(fileTab, ...tabs.filter(([k]) => ctxOn(k)).map(([k, l]) => h('button.rtab' + (k === tab ? '.on' : '') + (k === 'table' || k === 'picture' ? '.ctx' : ''), { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onmousedown: (e: Event) => e.preventDefault(), onclick: () => showTab(k), ondblclick: () => foldRibbon(true) }, h('span', l))));
    const p = tabs.find(([k]) => k === tab)![2]; if (panels.firstElementChild !== p) { closeGroups(); panels.replaceChildren(p); }
    tabBar.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); panels.inert = !body.isContentEditable && !['review', 'view', 'help'].includes(tab); panels.classList.toggle('off', panels.inert); refreshActive(panels); fit(p); markStyle(); markTheme();
  };

  // ---------- title bar (file menu etc.) ----------
  const fileTab: HTMLButtonElement = h('button.rtab.file', { type: 'button', 'aria-haspopup': 'true', onmousedown: (e: Event) => e.preventDefault(), onclick: () => menu(fileTab, [
    { label: 'New document', icon: 'filenew', run: () => void commit().then(host.newDoc) }, { label: 'Open or import a file...', icon: 'open', run: host.openFile }, { label: 'All documents', icon: 'home', run: () => void commit().then(host.goHome) }, SEP,
    { label: 'Save a copy to this device', icon: 'download', hint: 'Ctrl S', run: () => void saveNow() }, { label: 'Save to Google Drive', icon: 'cloud', run: host.driveConnect },
    { label: 'Download as Word, PDF and more...', icon: 'files', run: () => exportMenu() }, { label: 'Print', icon: 'print', hint: 'Ctrl P', run: () => window.print() }, SEP,
    { label: 'Copy everything for Word or Google Docs', icon: 'copy', run: () => void copyRich() }, { label: 'Make a copy', icon: 'copy', run: () => void commit().then(host.duplicate) }, SEP,
    { label: 'Version history', icon: 'history', run: () => setSide('history') }, { label: 'Document properties', icon: 'info', run: () => D.propsDialog(doc, (t, l, r) => { doc.title = t; title.value = t; doc.page.lang = l; doc.page.rtl = r; applyPage(); onInput(); }) }, { label: 'Delete document', icon: 'trash', run: host.remove },
  ]) }, h('span', 'File')) as HTMLButtonElement;
  async function saveNow() { await commit(true); const r = await exportDoc(doc, 'meedoc'); if (r) download(r.blob, r.name); toast('Saved. The .meedoc file is in your downloads.'); }
  function exportMenu() {
    modal('Download as', h('div.explist', ...EXPORTS.map((x) => h('button.exitem', { type: 'button', onclick: async () => { if (x.kind === 'pdf') { window.print(); return; } try { await commit(); const r = await exportDoc(doc, x.kind as ExportKind, host.author); if (!r) { toast('There is no table in this document to export.', 'err'); return; } download(r.blob, r.name); toast(`${r.name} is downloading.`); } catch (e) { toast((e as Error).message || 'Could not create that file.', 'err'); } } }, h('b', x.label), h('small', x.hint)))), [{ label: 'Close', primary: true }]);
  }
  async function copyRich() {
    const html = serialize(); const text = body.innerText;
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); toast('Copied. Paste it into Google Docs or Word.'); } catch { body.focus(); document.execCommand('selectAll'); document.execCommand('copy'); toast('Copied.'); }
  }
  const driveChip = h('button.drivechip', { type: 'button', onclick: () => host.driveConnect() });
  const paintDrive = () => { const i = driveInfo(); const m: Record<string, string> = { off: 'Save to Drive', ready: 'Saved to Drive', syncing: 'Saving to Drive...', expired: 'Reconnect Drive', error: 'Drive problem' }; driveChip.className = 'drivechip ' + i.status; driveChip.title = i.note || 'Saves this document to your Google Drive and keeps it level automatically.'; driveChip.setAttribute('aria-label', m[i.status]!); driveChip.replaceChildren(icon('cloud', 16), h('span', m[i.status]!)); };
  const offDrive = onDrive(paintDrive); paintDrive();
  const commentsBtn = h('button.topbtn', { type: 'button', title: 'Comments', 'aria-label': 'Comments', onclick: () => setSide('comments') }, icon('comment', 16), h('span', 'Comments')) as HTMLButtonElement;
  const setMode = (m: 'edit' | 'suggest' | 'view') => { doc.suggest = m === 'suggest'; body.contentEditable = m === 'view' ? 'false' : 'true'; modeLbl.textContent = { edit: 'Editing', suggest: 'Suggesting', view: 'Viewing' }[m]; if (m === 'suggest' && side !== 'changes') setSide('changes'); drawTabs(); save(); };
  const modeLbl = h('span', doc.suggest ? 'Suggesting' : 'Editing');
  const modeBtn = h('button.topbtn', { type: 'button', title: 'Editing mode', 'aria-label': 'Editing mode', 'aria-haspopup': 'true', onclick: () => popover(modeBtn, h('div.menu', ...([['edit', 'suggest', 'Editing', 'Make changes directly'], ['suggest', 'commentNew', 'Suggesting', 'Changes are marked to accept or reject'], ['view', 'eye', 'Viewing', 'Read without changing anything']] as const).map(([k, ic, l, d]) => h('button.mi' + (l === modeLbl.textContent ? '.on' : ''), { type: 'button', onclick: () => { closePop(); setMode(k); } }, icon(ic, 18), h('span.milabel', h('b', l), h('small', d))))), { align: 'right' }) }, icon('draw', 16), modeLbl, icon('chevron', 10)) as HTMLButtonElement;
  const shareBtn = h('button.topbtn.share', { type: 'button', title: 'Share', 'aria-label': 'Share', 'aria-haspopup': 'true', onclick: () => menu(shareBtn, [...(typeof navigator.canShare === 'function' ? [{ label: 'Send the Word file to an app...', icon: 'upload', run: () => void sendFile() }] : []), { label: 'Download as...', icon: 'download', run: exportMenu }, { label: 'Copy for Word or Google Docs', icon: 'copy', run: () => void copyRich() }, { label: 'Print or save as PDF', icon: 'print', run: () => window.print() }, { label: 'Save to Google Drive', icon: 'cloud', run: host.driveConnect }]) }, icon('upload', 16), h('span', 'Share'), icon('chevron', 10)) as HTMLButtonElement;
  async function sendFile() { try { await commit(); const r = await exportDoc(doc, 'docx', host.author); if (!r) return; const f = new File([r.blob], r.name, { type: r.blob.type }); if (!navigator.canShare?.({ files: [f] })) { download(r.blob, r.name); toast('This browser cannot send files, so it was downloaded instead.'); return; } await navigator.share({ files: [f], title: doc.title }); } catch (e) { if ((e as Error).name !== 'AbortError') toast('Could not share the file.', 'err'); } }
  const cmdBox = h('button.cmdbox', { type: 'button', title: 'Search every command (Ctrl Shift P)', onmousedown: (e: Event) => e.preventDefault(), onclick: () => palette() }, icon('command', 16), h('span', 'Search commands'));
  const top = h('header.edtop', h('button.ib.homebtn', { type: 'button', title: 'All documents', 'aria-label': 'All documents', onclick: () => void commit().then(host.goHome) }, h('img', { src: '/logo.svg', alt: '', width: 26, height: 26 })), h('div.quick', undoBtn, redoBtn, tb('print', 'Print', () => window.print(), { key: 'Ctrl P' })), h('div.titlewrap', title, status), h('span.sp'), cmdBox, h('span.sp'), driveChip, ...host.topRight);
  const tabRow = h('div.tabrow', tabBar, h('div.tabright', commentsBtn, modeBtn, shareBtn));

  // ---------- sidebar ----------
  type Side = 'none' | 'check' | 'outline' | 'comments' | 'changes' | 'history'; let side: Side = 'none';
  const sideBox = h('aside.side', { hidden: true, 'aria-label': 'Side panel' });
  function setSide(s: Side) { side = side === s ? 'none' : s; sideBox.hidden = side === 'none'; root.classList.toggle('hasside', side !== 'none'); renderSide(); refreshActive(panels); setTimeout(doZoom, 30); }
  function renderSide() {
    if (side === 'none') return;
    const head = h('div.sidehead', h('div.sidetabs', ...([['outline', 'Outline'], ['comments', 'Comments'], ['changes', 'Changes'], ['history', 'History'], ['check', 'Check']] as const).map(([k, l]) => h('button.sidetab' + (k === side ? '.on' : ''), { type: 'button', onclick: () => { side = k; renderSide(); } }, l))), h('button.ib', { type: 'button', 'aria-label': 'Close panel', onclick: () => setSide(side) }, icon('x')));
    const content = h('div.sidebody');
    if (side === 'outline') {
      const hs = Array.from(body.querySelectorAll<HTMLElement>('h1,h2,h3,h4,[data-t="title"]'));
      content.append(...(hs.length ? hs.map((x) => h('button.olitem.l' + (x.dataset.t ? '1' : x.tagName[1]), { type: 'button', onclick: () => x.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, x.textContent?.trim() || '(empty heading)')) : [h('p.hint', 'Headings you add show here. Click one to jump to it.')]));
    } else if (side === 'check') {
      const en = english(), seen = new Map<string, string[]>(); let left = 40; // looking up corrections takes a moment, so only the first 40 different words get one here
      const words = (t: string, have: Issue[]) => !en ? [] : badWords(t).filter((w) => !have.some((i) => i.kind === 'Spelling' && i.at === w.at)).map((w) => { const x = t.slice(w.at, w.end); let s = seen.get(x); if (!s) seen.set(x, (s = left-- > 0 ? suggest(x, 1) : [])); return { ...w, tip: s[0] ? `Did you mean "${s[0]}"?` : `"${x}" is not in the dictionary.`, fix: s[0] }; });
      const found = textBlocks().flatMap((b) => { const t = b.textContent ?? '', c = checkText(t, en); return [...c, ...words(t, c)].sort((x, y) => x.at - y.at).map((i) => ({ b, i })); }).slice(0, 200), ease = en ? readingEase(body.innerText) : null, range = blockRange;
      const pick = (b: HTMLElement, i: Issue) => { const r = range(b, i); if (!r || !b.isConnected) { renderSide(); return false; } body.focus({ preventScroll: true }); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); b.scrollIntoView({ block: 'center', behavior: 'smooth' }); return true; };
      const sample = (b: HTMLElement, i: Issue) => { const t = b.textContent!, a = Math.max(0, i.at - 24), z = Math.min(t.length, Math.min(i.end, i.at + 60) + 24); return h('div.cmq', (a ? '...' : '') + t.slice(a, i.at), h('mark', t.slice(i.at, Math.min(i.end, i.at + 60)).replace(/ /g, '\u00a0')), t.slice(Math.min(i.end, i.at + 60), z) + (z < t.length ? '...' : '')); };
      content.append(h('button.btn.sm', { type: 'button', onclick: () => renderSide() }, 'Check again'), h('p.hint', `${found.length ? `${found.length} thing${found.length === 1 ? '' : 's'} to look at.` : 'Nothing to fix.'}${ease === null ? '' : ` Reading ease ${ease} of 100, ${ease >= 60 ? 'easy to read' : ease >= 40 ? 'fairly hard' : 'hard to read'}.`} Your text is checked on this device.`),
        ...found.map(({ b, i }) => h('div.cmcard', h('div.cmm', i.kind), sample(b, i), h('div.cmt', i.tip), h('div.cmact', i.fix === undefined ? null : h('button.lnk', { type: 'button', onclick: () => { if (pick(b, i)) { document.execCommand(i.fix ? 'insertText' : 'delete', false, i.fix); onInput(); renderSide(); } } }, 'Fix'), h('button.lnk', { type: 'button', onclick: () => pick(b, i) }, 'Show'), i.kind === 'Spelling' ? h('button.lnk', { type: 'button', onclick: () => { learnWord(b.textContent!.slice(i.at, i.end), true); respell(); renderSide(); } }, 'Add to dictionary') : null))));
    } else if (side === 'comments') {
      const list = ed.comments.filter((c) => body.querySelector(`.cm[data-id="${c.id}"]`));
      content.append(h('button.btn.sm', { type: 'button', onclick: () => addCommentFlow() }, 'New comment on selection'), ...(list.length ? list.map((c) => h('div.cmcard' + (c.resolved ? '.done' : ''), { id: 'cm-' + c.id, onclick: () => body.querySelector(`.cm[data-id="${c.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) },
        h('div.cmq', `"${c.quote ?? ''}"`), h('div.cmt', c.text), h('div.cmm', `${c.by} · ${new Date(c.at).toLocaleString()}`),
        ...(c.replies ?? []).map((r) => h('div.cmreply', h('b', r.by), ' ', r.text)),
        h('div.cmact', h('button.lnk', { type: 'button', onclick: (e: Event) => { e.stopPropagation(); ask('Reply', 'Your reply', '', (t) => { (c.replies ??= []).push({ text: t, by: host.author, at: Date.now() }); onInput(); }); } }, 'Reply'), h('button.lnk', { type: 'button', onclick: (e: Event) => { e.stopPropagation(); c.resolved = !c.resolved; onInput(); } }, c.resolved ? 'Reopen' : 'Resolve'), h('button.lnk.danger', { type: 'button', onclick: (e: Event) => { e.stopPropagation(); O.removeComment(ed, c.id); } }, 'Delete')))) : [h('p.hint', 'Select words and choose New comment. Notes appear here for you and your readers.')]));
    } else if (side === 'changes') {
      const ch = Array.from(body.querySelectorAll<HTMLElement>('ins[data-by], del[data-by]'));
      content.append(h('div.sidehint', doc.suggest ? 'Suggesting is on.' : 'Suggesting is off.'), ...(ch.length ? [h('div.cmact', h('button.btn.sm', { type: 'button', onclick: () => O.resolveChanges(ed, true) }, 'Accept all'), h('button.btn.ghost.sm', { type: 'button', onclick: () => O.resolveChanges(ed, false) }, 'Reject all')), ...ch.map((c) => h('div.cmcard', h('div.cmq', c.tagName === 'INS' ? 'Added' : 'Removed'), h('div.cmt' + (c.tagName === 'DEL' ? '.struck' : ''), (c.textContent ?? '').slice(0, 160)), h('div.cmm', c.dataset.by ?? ''), h('div.cmact', h('button.lnk', { type: 'button', onclick: () => O.resolveChanges(ed, true, c) }, 'Accept'), h('button.lnk', { type: 'button', onclick: () => O.resolveChanges(ed, false, c) }, 'Reject'))))] : [h('p.hint', 'Turn on Suggesting in Review. Your edits are marked so you can accept or reject each one.')]));
    } else {
      content.append(h('button.btn.sm', { type: 'button', onclick: () => ask('Save this version', 'Name', 'Version ' + new Date().toLocaleString(), (n) => void (async () => { await commit(); await addVersion(doc, n); renderSide(); toast('Version saved.'); })()) }, 'Save this version'), h('p.hint', 'Loading...'));
      void versions(doc.id).then((vs) => { content.querySelector('.hint')?.remove(); content.append(...(vs.length ? vs.map((v) => h('div.cmcard', h('div.cmt', v.label || 'Automatic version'), h('div.cmm', `${new Date(v.at).toLocaleString()} · ${v.words} words`), h('div.cmact', h('button.lnk', { type: 'button', onclick: () => { modal('Go back to this version?', h('p', 'Your current text is kept in history first.'), [{ label: 'Cancel' }, { label: 'Restore', primary: true, run: () => void (async () => { await commit(); await addVersion(doc, 'Before restore'); body.innerHTML = v.html; onInput(); toast('Version restored.'); })() }]); } }, 'Restore'), h('button.lnk.danger', { type: 'button', onclick: async () => { await delVersion(v.id); renderSide(); } }, 'Delete')))) : [h('p.hint', 'Versions are saved automatically as you work.')])); });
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
  const repRow = h('div.findrow', { hidden: true }, rep, h('button.btn.sm.ghost', { type: 'button', onclick: replaceOne }, 'Replace'), h('button.btn.sm', { type: 'button', onclick: replaceAll }, 'Replace all'));
  const findBar = h('div.findbar', { hidden: true, role: 'search' }, h('div.findrow', q, chip('Aa', 'cs', 'Match case'), chip('Word', 'word', 'Whole word'), chip('.*', 're', 'Regular expression'), count, h('button.ib', { type: 'button', 'aria-label': 'Previous', onclick: () => go(-1) }, icon('up', 16)), h('button.ib', { type: 'button', 'aria-label': 'Next', onclick: () => go(1) }, icon('chevron', 16)), h('button.ib', { type: 'button', 'aria-label': 'Close find', onclick: () => toggleFind(false) }, icon('x', 16))), repRow);
  q.oninput = run; q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') toggleFind(false); };
  function toggleFind(on = !findOn, withRep = false) { findOn = on; findBar.hidden = !on; repRow.hidden = !withRep; if (on) { const s = getSelection()?.toString(); if (s && s.length < 80) q.value = s; q.focus(); q.select(); run(); } else { hits = []; highlight(); ed.focus(); } }

  // ---------- status bar ----------
  const sWords = h('button.sbtn', { type: 'button', title: 'Word count', onclick: () => D.countDialog(body.innerText, getSelection()?.toString() ?? '') }), sPage = h('span'), sRead = h('span.wide'), sLang = h('span.wide');
  const updateStats = () => { const w = countWords(body.innerText), s = getSelection(), sel = s?.rangeCount && body.contains(s.anchorNode) ? s.toString() : ''; sWords.textContent = sel ? `${countWords(sel)} of ${w} words` : `${w} word${w === 1 ? '' : 's'}`; sPage.textContent = doc.page.cols > 1 || paper.classList.contains('web') ? 'One long page' : `Page ${Math.min(curPage, pages)} of ${pages}`; sRead.textContent = `${Math.max(1, Math.round(w / 220))} min read`; sLang.textContent = LANGS.find(([c]) => c === doc.page.lang)?.[1] ?? ''; };
  const vbtn = (ic: string, l: string, f: () => void) => h('button.ib', { type: 'button', title: l, 'aria-label': l, onclick: f }, icon(ic, 16));
  const statusBar = h('footer.status', sPage, sWords, sRead, sLang, h('span.sp'), h('span.vbtns', vbtn('focus', 'Focus mode', () => setFocus(true)), vbtn('printview', 'Page view', () => setWeb(false)), vbtn('webview', 'Web view', () => setWeb(true))), h('button.ib', { type: 'button', 'aria-label': 'Zoom out', onclick: () => zoomBy(-.1) }, '\u2212'), zoomSl, h('button.ib', { type: 'button', 'aria-label': 'Zoom in', onclick: () => zoomBy(.1) }, '+'), zoomLbl);

  // ---------- selection and keys ----------
  const slash = h('div.slash', { hidden: true, role: 'listbox' }); let slashItems: { label: string; hint: string; run: () => void }[] = [], slashI = 0, slashRange: Range | null = null;
  const SLASH = (): typeof slashItems => [
    { label: 'Heading 1', hint: 'Big section title', run: () => O.setBlockStyle(ed, 'h1') }, { label: 'Heading 2', hint: 'Medium title', run: () => O.setBlockStyle(ed, 'h2') }, { label: 'Heading 3', hint: 'Small title', run: () => O.setBlockStyle(ed, 'h3') },
    { label: 'Bulleted list', hint: '- item', run: () => O.exec(ed, 'insertUnorderedList') }, { label: 'Numbered list', hint: '1. item', run: () => O.exec(ed, 'insertOrderedList') }, { label: 'Checklist', hint: 'Tick things off', run: () => O.toggleChecklist(ed) },
    { label: 'Table', hint: '3 by 3', run: () => O.insertTable(ed, 3, 3) }, { label: 'Picture', hint: 'From your device', run: () => D.imageDialog((f) => void O.insertImageFiles(ed, f), (u) => O.insertImageUrl(ed, u)) },
    { label: 'Quote', hint: 'Pull quote', run: () => O.setBlockStyle(ed, 'quote') }, { label: 'Code block', hint: 'Monospace', run: () => O.setBlockStyle(ed, 'code') }, { label: 'Divider', hint: 'Horizontal line', run: () => O.insertHtml(ed, '<hr><p><br></p>') },
    { label: 'Callout', hint: 'Highlighted note', run: () => O.insertHtml(ed, '<table class="callout" style="width: 100%"><tbody><tr><td style="background-color: #fff9db; border-left: 4px solid #f59f00"><b>Tip</b><br>Type here</td></tr></tbody></table><p><br></p>') },
    { label: 'Page break', hint: 'Start a new page', run: () => O.insertHtml(ed, '<div class="pb" contenteditable="false"></div><p><br></p>') }, { label: 'Table of contents', hint: 'From your headings', run: () => O.insertToc(ed) },
    { label: 'Equation', hint: 'x^2, fractions', run: () => D.equationDialog('', (html) => O.insertInline(ed, html)) }, { label: 'Emoji', hint: 'Pick one', run: () => D.charDialog('emoji', (s) => O.insertHtml(ed, s)) }, { label: "Today's date", hint: '', run: insDate },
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
  body.addEventListener('input', (e) => { md(e as InputEvent); onInput(true); slashCheck(); });
  body.addEventListener('beforeinput', (e) => { const t = (e as InputEvent).inputType; if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); travel(t === 'historyUndo' ? -1 : 1); } });
  body.addEventListener('keydown', (e) => {
    if (!slash.hidden) { if (e.key === 'ArrowDown') { e.preventDefault(); slashI = (slashI + 1) % slashItems.length; slashOpen(slashRange!, ''); slashCheck(); return; } if (e.key === 'ArrowUp') { e.preventDefault(); slashI = (slashI - 1 + slashItems.length) % slashItems.length; slashCheck(); return; } if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); slashPick(slashI); return; } if (e.key === 'Escape') { slashClose(); return; } }
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Tab') { const c = O.curCell(ed); if (c) { e.preventDefault(); const cells = Array.from(c.closest('table')!.querySelectorAll<HTMLTableCellElement>('td,th')); const i = cells.indexOf(c) + (e.shiftKey ? -1 : 1); if (i >= cells.length) { O.tableOp(ed, 'rowBelow'); const all = Array.from(c.closest('table')!.querySelectorAll<HTMLTableCellElement>('td,th')); sel(all[i]!); } else if (cells[i]) sel(cells[i]!); return; } if (O.selBlocks(ed)[0]?.closest('li')) { e.preventDefault(); O.exec(ed, e.shiftKey ? 'outdent' : 'indent'); return; } e.preventDefault(); O.exec(ed, 'insertText', '\u2003'); return; }
    if (!mod) return;
    if (k === 'k' && !e.shiftKey) { e.preventDefault(); D.linkDialog(getSelection()?.toString() ?? '', (u, t) => O.insertLink(ed, u, t)); }
    else if ((k === 'f' || k === 'h') && !e.altKey) { e.preventDefault(); toggleFind(true, k === 'h'); }
    else if (k === 'z' || k === 'y') { e.preventDefault(); travel(k === 'y' || e.shiftKey ? 1 : -1); }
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
    const keep = O.selRange(ed)?.cloneRange() ?? saved; const seen = new Set<string>();
    const all = tabs.filter(([k]) => ctxOn(k)).flatMap(([k, name, el]) => Array.from(el.querySelectorAll<HTMLButtonElement>('button.rb[aria-label],button.gtile'), (b) => ({ k, name, b, l: b.getAttribute('aria-label')! }))).filter((x) => !seen.has(x.l) && !!seen.add(x.l));
    const q = h('input', { type: 'search', placeholder: 'Type what you want to do, e.g. table, margins, comment', 'aria-label': 'Search commands' }) as HTMLInputElement; const list = h('div.cmdlist'); let close: () => void = () => undefined;
    const run = (x: (typeof all)[number]) => { close(); setTimeout(() => { saved = keep; ed.restore(); showTab(x.k); const g = x.b.closest<HTMLElement>('.rg'); if (g) openGroup(g); x.b.click(); }, 180); };
    const draw = () => { const t = q.value.toLowerCase().split(/\s+/); const hit = all.filter((x) => t.every((w) => `${x.l} ${x.name} ${x.b.textContent} ${ALSO[x.l] ?? ''}`.toLowerCase().includes(w))).slice(0, 40); list.replaceChildren(...(hit.length ? hit.map((x) => h('button.mi', { type: 'button', onclick: () => run(x) }, (x.b.matches('.mini,.combo') ? null : x.b.querySelector('svg')?.cloneNode(true) as Node | undefined) ?? h('span.mispace'), h('span.milabel', x.l.split(': ').length > 1 && !x.l.startsWith('Style') ? x.l.split(': ')[0]! : x.l), h('kbd', /\(([^()]+)\)$/.exec(x.b.title)?.[1] ?? x.name))) : [h('p.hint', 'No command with that name.')])); };
    q.oninput = draw; q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); (list.querySelector('button') as HTMLElement | null)?.click(); } };
    draw(); close = modal('Search commands', h('div', q, list));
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
  function fmtCopy() { const n = getSelection()?.anchorNode; const e = n && (n.nodeType === 1 ? n as HTMLElement : n.parentElement); if (e && ed.el.contains(e)) { fmt = look(e); toast('Format copied.'); } }
  function fmtPaste() { const r = O.selRange(ed); if (!fmt || !r || r.collapsed) return; const sp = document.createElement('span'); Object.assign(sp.style, JSON.parse(fmt)); sp.appendChild(r.extractContents()); r.insertNode(sp); ed.changed(); }
  body.addEventListener('keydown', (e) => { if (e.key === 'F3') { e.preventDefault(); toggleFind(true); go(e.shiftKey ? -1 : 1); } else if (e.key === 'F3') return; });
  function sel(n: Node) { const r = document.createRange(); r.selectNodeContents(n); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); }
  document.addEventListener('keydown', docKeys); function docKeys(e: KeyboardEvent) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !body.contains(e.target as Node)) { e.preventDefault(); void saveNow(); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { /* browser print handles the page */ } if (e.key === 'Escape' && root.classList.contains('focus') && !document.querySelector('.dlg')) setFocus(false); if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p' && !body.contains(e.target as Node)) { e.preventDefault(); palette(); } }
  const leave = h('button.leavefocus', { type: 'button', onclick: () => setFocus(false) }, icon('x', 16), 'Leave focus (Esc)');
  function setFocus(on: boolean) { root.classList.toggle('focus', on); closePop(); setTimeout(doZoom, 30); ed.focus(); }
  // double-click the top or bottom margin to edit the header or footer
  paper.addEventListener('dblclick', (e) => { if (body.contains(e.target as Node) || !body.isContentEditable || paper.classList.contains('web')) return; const y = ((e.clientY - paper.getBoundingClientRect().top) / zoomNow()) % (pageH() + GAP); if (y < doc.page.margin.t * PX || y > pageH() - doc.page.margin.b * PX) hfGo(); });
  const fontName = (f: string) => FONTS.includes(f) ? f : (Object.entries(FONT_ALIAS).filter(([, v]) => v === f).map(([k]) => FONTS.find((x) => x.toLowerCase() === k)).find((x) => x === doc.page.font) ?? f);

  // ---------- spelling ----------
  // English documents are checked against MeeDoc's own word list, so the red lines and the right-click corrections always agree. Other languages keep the browser's check.
  type Marks = { highlights?: Map<string, unknown> }; const HLC = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight, marksIn = (CSS as unknown as Marks).highlights;
  const english = () => /^en/.test(doc.page.lang || 'en'), ownSpell = () => spellOn && english() && spellReady() && !!HLC && !!marksIn;
  const textBlocks = () => Array.from(body.querySelectorAll<HTMLElement>('p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote')).filter((b) => !b.querySelector('p,li,td,h1,h2,h3') && !b.closest('.toc,.eq,pre'));
  const blockRange = (b: HTMLElement, i: { at: number; end: number }) => { const w = document.createTreeWalker(b, 4), r = document.createRange(); let n = 0, on = false; while (w.nextNode()) { const t = w.currentNode as Text; if (!on && i.at < n + t.length) { r.setStart(t, i.at - n); on = true; } if (on && i.end <= n + t.length) { r.setEnd(t, i.end - n); return r; } n += t.length; } return null; };
  const badWords = (t: string): Issue[] => { const out: Issue[] = []; for (const m of t.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'\u2019]*(?:[@./_-][\p{L}\p{N}'\u2019]+)*/gu)) { if (/[@/_]|\.\p{L}/u.test(m[0])) continue; for (const p of m[0].matchAll(/[^-.]+/g)) { const w = p[0].replace(/['\u2019]+$/, ''); if (misspelt(w)) out.push({ at: m.index + p.index, end: m.index + p.index + w.length, kind: 'Spelling', tip: '' }); } } return out; };
  const respell = () => {
    body.spellcheck = spellOn && !ownSpell(); marksIn?.delete('spell'); if (!ownSpell()) return;
    const s = getSelection(), n = s?.isCollapsed && document.activeElement === body ? s.anchorNode : null, o = s?.anchorOffset ?? 0, rs: Range[] = [];
    for (const b of textBlocks()) for (const i of badWords(b.textContent ?? '')) { const r = blockRange(b, i); if (r && !(n && r.isPointInRange(n, o) && !r.startContainer.parentElement?.closest('a'))) rs.push(r); } // the word being typed is left alone
    if (rs.length) marksIn!.set('spell', new HLC!(...rs));
  };
  const spellSoon = debounce(respell, 450); void loadWords().then(() => spellSoon());

  // ---------- right click ----------
  const replaceRange = (r: Range, v: string) => { body.focus({ preventScroll: true }); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); document.execCommand(v ? 'insertText' : 'delete', false, v); ed.changed(); };
  const spotAt = (x: number, y: number): { node: Node; at: number } | null => { const D2 = document as unknown as { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null; caretRangeFromPoint?(x: number, y: number): Range | null }; const p = D2.caretPositionFromPoint?.(x, y); if (p) return { node: p.offsetNode, at: p.offset }; const r = D2.caretRangeFromPoint?.(x, y); return r ? { node: r.startContainer, at: r.startOffset } : null; };
  /** Corrections for the word or phrase under the pointer. */
  const fixesAt = (e: MouseEvent): Item[] => {
    const spot = spotAt(e.clientX, e.clientY); if (!spot || spot.node.nodeType !== 3) return []; const b = spot.node.parentElement?.closest<HTMLElement>('p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote'); if (!b || !body.contains(b) || b.closest('.toc,.eq,pre')) return [];
    const pre = document.createRange(); pre.selectNodeContents(b); pre.setEnd(spot.node, spot.at); const pos = pre.toString().length, t = b.textContent ?? '', on = (i: Issue) => i.at <= pos && pos <= i.end;
    const bad = english() && spellOn ? badWords(t).find(on) : undefined, near = checkText(t, english()).filter((i) => i.fix !== undefined && on(i) && !(bad && i.kind === 'Spelling'));
    const put = (i: Issue, v: string) => () => { const r = blockRange(b, i); if (r) replaceRange(r, v); }, out: Item[] = [];
    if (bad) { const w = t.slice(bad.at, bad.end), s = suggest(w); out.push(...(s.length ? s.map((x) => ({ label: x, icon: 'spell', style: 'font-weight:600', run: put(bad, x) })) : [{ label: 'No suggestions' }]), { label: 'Ignore this word', icon: 'eye', run: () => { learnWord(w, false); respell(); } }, { label: 'Add to my dictionary', icon: 'plus', run: () => { learnWord(w, true); respell(); toast(`"${w}" is in your dictionary.`); } }, SEP); }
    for (const i of near) out.push({ label: i.fix!.trim() ? `Change to "${i.fix}"` : 'Remove the extra space', icon: 'proof', hint: i.kind, run: put(i, i.fix!) }); if (near.length) out.push(SEP);
    return out;
  };
  const colourAt = (p: [number, number], label: string, use: (c: string | null) => void) => () => { popover(h('i'), colorPanel((c) => { closePop(); use(c); }, label), { at: p }); };
  const strip = (p: [number, number]) => { const s = h('div.ctxstrip', { onclick: () => setTimeout(() => refreshActive(s)) }, tb('bold', 'Bold', X('bold'), { active: act('bold') }), tb('italic', 'Italic', X('italic'), { active: act('italic') }), tb('underline', 'Underline', X('underline'), { active: act('underline') }), tb('highlight', 'Highlight', colourAt(p, 'Highlight', (c) => O.exec(ed, 'hiliteColor', c ?? 'transparent'))), tb('color', 'Text colour', colourAt(p, 'Text colour', (c) => O.exec(ed, 'foreColor', c ?? '#000000'))), h('i.rsep'), tb('grow', 'Larger text', step(1)), tb('shrink', 'Smaller text', step(-1)), h('i.rsep'), tb('ul', 'Bullets', X('insertUnorderedList'), { active: inUl }), tb('ol', 'Numbering', X('insertOrderedList'), { active: inOl })); refreshActive(s); return s; };
  const zoomItems = (): Item[] => [{ label: 'Zoom in', icon: 'plus', run: () => zoomBy(.1) }, { label: 'Zoom out', icon: 'zoom', run: () => zoomBy(-.1) }, { label: 'Actual size', icon: 'zoom100', run: zoomTo(1) }, { label: 'Fit page width', icon: 'pagewidth', on: zoomMode === 'fit', run: zoomTo('fit') }];
  const selectAll: Item = { label: 'Select all', icon: 'select', hint: 'Ctrl A', run: () => { ed.focus(); document.execCommand('selectAll'); } };
  const copyLink = (u: string) => () => { navigator.clipboard.writeText(u).then(() => toast('Link copied.'), () => toast('Your browser blocked copying.', 'err')); };
  const picItems = (i: HTMLImageElement): Item[] => {
    const grab = (cmd: 'cut' | 'copy') => () => { const r = document.createRange(); r.selectNode(i); body.focus({ preventScroll: true }); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); i.classList.remove('selimg'); document.execCommand(cmd); if (cmd === 'cut') { imgSelect(null); ed.changed(); } else imgSelect(i); }; const put = (how: Parameters<typeof O.imgAlign>[1]) => pic((x) => O.imgAlign(x, how)), wide = (k: number) => pic((x) => { x.removeAttribute('height'); x.style.height = ''; x.setAttribute('width', String(Math.round(body.clientWidth * k))); });
    return [{ label: 'Cut', icon: 'cut', run: grab('cut') }, { label: 'Copy', icon: 'copy', run: grab('copy') }, { label: 'Save picture', icon: 'download', run: () => { fetch(i.src).then((r) => r.blob()).then((b) => download(b, `${(i.alt || 'picture').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 60) || 'picture'}.${(/\/(\w+)/.exec(b.type)?.[1] ?? 'png').replace('jpeg', 'jpg')}`), () => toast('That picture could not be saved.', 'err')); } }, SEP,
      ...(i.dataset.meeApp ? [{ label: `Edit in ${meeAppName(i.dataset.meeApp)}`, icon: 'swap', run: () => { window.open(sourceUrl(i.dataset.meeApp!, i.dataset.meeSrc!), '_blank', 'noopener'); toast('Opened. Save there and this picture updates when you come back.'); } }, { label: `Update from ${meeAppName(i.dataset.meeApp)}`, icon: 'swap', run: () => { void refreshLinked(i).then((c) => { if (c) ed.changed(); }); } }, SEP] : []),
      { label: 'Change picture...', icon: 'swap', run: () => swapPic.click() }, { label: 'Alt text...', icon: 'alt', run: altGo }, SEP, { label: 'In line with the text', icon: 'imgInline', run: put('inline') }, { label: 'Wrap text, picture on the left', icon: 'wrapL', run: put('wrapL') }, { label: 'Wrap text, picture on the right', icon: 'wrapR', run: put('wrapR') }, { label: 'Centre', icon: 'imgCenter', run: put('center') }, SEP,
      { label: 'Half the page width', icon: 'pagewidth', run: wide(.5) }, { label: 'Full page width', icon: 'pagewidth', run: wide(1) }, SEP, { label: 'Delete picture', icon: 'trash', hint: 'Del', run: () => delPic() }];
  };
  const textItems = (e: MouseEvent, t: HTMLElement): Item[] => {
    const on = body.isContentEditable, r = O.selRange(ed), some = !!r && !r.collapsed, a = t.closest<HTMLAnchorElement>('a[href]'), cm = t.closest<HTMLElement>('.cm'), ch = t.closest<HTMLElement>('ins[data-by],del[data-by]'), eq = t.closest<HTMLElement>('.eq'), toc = t.closest<HTMLElement>('.toc'), cell = t.closest('td,th'), p = at(e), out: Item[] = on ? fixesAt(e) : [];
    if (on && some) out.push({ label: 'Cut', icon: 'cut', hint: 'Ctrl X', run: cutCopy('cut') }); if (some) out.push({ label: 'Copy', icon: 'copy', hint: 'Ctrl C', run: cutCopy('copy') });
    if (on) out.push({ label: 'Paste', icon: 'paste', hint: 'Ctrl V', run: () => void pasteText(false) }, { label: 'Paste text only', icon: 'files', hint: 'Ctrl Shift V', run: () => void pasteText(true) }); out.push(SEP);
    if (a && !toc) { const u = a.getAttribute('href') ?? ''; out.push({ label: 'Open link', icon: 'open', hint: 'Ctrl click', run: () => { if (u[0] === '#') body.querySelector(`[id="${u.slice(1).replace(/\W/g, '')}"]`)?.scrollIntoView({ behavior: 'smooth' }); else window.open(u, '_blank', 'noopener'); } }, ...(u[0] === '#' ? [] : [{ label: 'Copy link', icon: 'link', run: copyLink(u) }]), ...(on ? [{ label: 'Edit link...', icon: 'suggest', run: () => ask('Edit link', 'Address', u, (v) => { const x = /^[a-z]+:|^#/i.test(v) ? v : `https://${v}`; if (!/^(https?:|mailto:|tel:|#)/i.test(x)) { toast('Use a web address, an email or a phone link.', 'err'); return; } a.setAttribute('href', x); ed.changed(); }) }, { label: 'Remove link', icon: 'x', run: () => { a.replaceWith(...Array.from(a.childNodes)); ed.changed(); } }] : []), SEP); }
    if (ch && on) out.push({ label: 'Accept this change', icon: 'accept', run: () => { O.resolveChanges(ed, true, ch); renderSide(); } }, { label: 'Reject this change', icon: 'reject', run: () => { O.resolveChanges(ed, false, ch); renderSide(); } }, SEP);
    if (cm) out.push({ label: 'Show comment', icon: 'comment', run: () => { side = 'none'; setSide('comments'); } }, ...(on ? [{ label: 'Delete comment', icon: 'commentX', run: () => { O.removeComment(ed, cm.dataset.id!); renderSide(); } }] : []), SEP);
    if (eq && on) out.push({ label: 'Edit equation...', icon: 'equation', run: () => eq.click() }, { label: 'Delete equation', icon: 'trash', run: () => { eq.remove(); ed.changed(); } }, SEP);
    if (toc && on) out.push({ label: 'Update contents', icon: 'refresh', run: () => { O.updateToc(ed); toast('Table of contents updated.'); } }, { label: 'Delete contents', icon: 'trash', run: () => { toc.remove(); ed.changed(); } }, SEP);
    if (cell && on) out.push({ label: 'Insert row above', icon: 'rowAbove', run: TO('rowAbove') }, { label: 'Insert row below', icon: 'rowBelow', run: TO('rowBelow') }, { label: 'Insert column left', icon: 'colLeft', run: TO('colLeft') }, { label: 'Insert column right', icon: 'colRight', run: TO('colRight') }, SEP, { label: 'Merge with the right cell', icon: 'mergeR', run: TO('mergeRight') }, { label: 'Merge with the cell below', icon: 'mergeD', run: TO('mergeDown') }, ...((cell as HTMLTableCellElement).colSpan > 1 || (cell as HTMLTableCellElement).rowSpan > 1 ? [{ label: 'Split cell', icon: 'split', run: TO('split') }] : []), { label: 'Cell shading...', icon: 'shading', run: colourAt(p, 'Cell shading', (c) => O.cellColor(ed, c)) }, SEP, { label: 'Delete row', icon: 'trash', run: TO('delRow') }, { label: 'Delete column', icon: 'trash', run: TO('delCol') }, { label: 'Delete table', icon: 'delTable', run: TO('delTable') }, SEP);
    if (on && !cell) out.push({ label: 'Font...', icon: 'fonts', run: () => openFont() }, { label: 'Paragraph...', icon: 'spacing', run: () => openPara() }, SEP);
    if (on && !a && some) out.push({ label: 'Link...', icon: 'link', hint: 'Ctrl K', run: linkGo }); if (on && some) out.push({ label: 'New comment', icon: 'commentNew', run: () => addCommentFlow() });
    if (some) out.push({ label: 'Read aloud', icon: 'speaker', run: () => O.speakSelection(ed, speech()) }); if (!on) out.push({ label: 'Turn editing on', icon: 'suggest', run: () => setMode('edit') });
    out.push(selectAll); return out;
  };
  root.addEventListener('contextmenu', (e) => {
    const t = e.target as HTMLElement; if (t.closest('input,textarea')) return; // text boxes get the common menu
    if ((e as PointerEvent).pointerType === 'touch' && body.contains(t) && t.tagName !== 'IMG') return; // a long press selects text on a phone
    e.preventDefault(); const p = at(e), on = body.isContentEditable;
    if (body.contains(t)) { const img = t.tagName === 'IMG' && on ? (t as HTMLImageElement) : null; if (img !== curImg) imgSelect(img); if (img) { ctxMenu(p, picItems(img)); return; } onSel(); ctxMenu([p[0], p[1] + 12], textItems(e, t), on && !t.closest('.eq,.toc') ? strip(p) : undefined); return; }
    if (paper.contains(t)) { ctxMenu(p, [...(on ? [{ label: 'Header and footer...', icon: 'header', run: hfGo }, { label: 'Margins and paper...', icon: 'margins', run: pageGo }, { label: 'Page colour...', icon: 'pagecolor', run: colourAt(p, 'Page colour', (c) => setPage((x) => { x.color = c ?? '#ffffff'; })) }, { label: doc.page.border ? 'Remove page border' : 'Add page border', icon: 'pageborder', run: () => setPage((x) => { x.border = !x.border; }) }, SEP, { label: 'Paste', icon: 'paste', hint: 'Ctrl V', run: () => void pasteText(false) }] : []), selectAll, SEP, ...zoomItems()]); return; }
    if (scroller.contains(t)) { ctxMenu(p, [...zoomItems(), SEP, { label: ruler.hidden ? 'Show ruler' : 'Hide ruler', icon: 'ruler', run: () => { ruler.hidden = !ruler.hidden; localStorage.setItem('meedoc.ruler', ruler.hidden ? '0' : '1'); refreshActive(panels); } }, { label: 'Print', icon: 'print', hint: 'Ctrl P', run: () => window.print() }]); return; }
    if (t.closest('.ribbon')) { const f = root.classList.contains('tabsonly'); ctxMenu(p, [{ label: f ? 'Show the ribbon' : 'Hide the ribbon', icon: 'chevron', run: () => foldRibbon(!f) }, { label: 'Search commands...', icon: 'find', hint: 'Ctrl Shift P', run: () => palette() }, { label: 'Keyboard shortcuts', icon: 'keyboard', hint: 'Ctrl /', run: () => D.shortcutsDialog() }]); return; }
    if (t.closest('.status')) { ctxMenu(p, zoomItems()); return; }
    closePop();
  });

  // back from editing a linked picture in its own application: bring every one up to date
  let linkAt = 0;
  const upLinked = async () => { if (document.hidden || Date.now() - linkAt < 8000) return; linkAt = Date.now(); let n = 0; for (const i of Array.from(body.querySelectorAll<HTMLImageElement>('img[data-mee-app]'))) if (await refreshLinked(i, true)) n++; if (n) ed.changed(); };
  addEventListener('focus', () => void upLinked()); document.addEventListener('visibilitychange', () => void upLinked());

  // ---------- pinch and Ctrl + wheel ----------
  // Zooms the document around the pointer; the page around it never moves.
  let zGoal = 0, zAt: [number, number] = [0, 0], zRaf = 0;
  const zoomAt = (z: number, x: number, y: number) => {
    zGoal = Math.max(.3, Math.min(3, z)); zAt = [x, y]; if (zRaf) return;
    zRaf = requestAnimationFrame(() => {
      zRaf = 0; const was = zoomNow(), a = paper.getBoundingClientRect(), fx = (zAt[0] - a.left) / was, fy = (zAt[1] - a.top) / was; zoomMode = zGoal; doZoom(); const now = zoomNow(), b = paper.getBoundingClientRect();
      scroller.scrollLeft += b.left + fx * now - zAt[0]; scroller.scrollTop += b.top + fy * now - zAt[1]; placeImgBar();
    });
  };
  const from = () => (zRaf ? zGoal : zoomNow());
  const onWheel = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); if (!scroller.contains(e.target as Node)) return; closePop(); const d = Math.max(-12, Math.min(12, e.deltaY * (e.deltaMode ? 16 : 1))); zoomAt(from() * Math.exp(-d / 100), e.clientX, e.clientY); };
  document.addEventListener('wheel', onWheel, { passive: false });
  const inDoc = (e: Event) => scroller.contains(e.target as Node); let gz = 1;
  const gesture = (e: Event) => { e.preventDefault(); if (!inDoc(e)) return; const g = e as Event & { scale: number; clientX: number; clientY: number }; if (e.type === 'gesturestart') gz = zoomNow(); else zoomAt(gz * g.scale, g.clientX, g.clientY); };
  const apple = 'ongesturestart' in window; if (apple) for (const k of ['gesturestart', 'gesturechange']) document.addEventListener(k, gesture, { passive: false }); // Safari
  let td = 0; const gap = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
  if (!apple) {
    scroller.addEventListener('touchstart', (e) => { td = e.touches.length === 2 ? gap(e) : 0; gz = zoomNow(); }, { passive: true });
    scroller.addEventListener('touchmove', (e) => { if (!td || e.touches.length !== 2) return; e.preventDefault(); zoomAt(gz * gap(e) / td, (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2, (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2); }, { passive: false });
  }

  const onSel = () => {
    const s = getSelection(); if (!s?.rangeCount) return; const r = s.getRangeAt(0); if (!body.contains(r.commonAncestorContainer) || (document.activeElement !== body && !body.contains(document.activeElement))) return;
    saved = r.cloneRange(); 
    fontBtn.firstElementChild!.textContent = fontName(O.currentFont(ed)) || doc.page.font; if (document.activeElement !== sizeIn) sizeIn.value = String(O.currentSizePt(ed) ?? doc.page.fontSize);
    const t = !!O.curCell(ed); if (t !== inTable) { inTable = t; drawTabs(); }
    refreshActive(panels); markStyle(); spellSoon(); const b0 = O.selBlocks(ed)[0]; spins.forEach((x) => x.sync(b0)); stats();
    const rc = r.getBoundingClientRect(); if (rc.height || rc.width) curPage = Math.max(1, Math.floor((rc.top - paper.getBoundingClientRect().top) / zoomNow() / (pageH() + GAP)) + 1);
    if (root.classList.contains('typewriter') && s.isCollapsed) { const rr = r.getBoundingClientRect(); const sr = scroller.getBoundingClientRect(); if (rr.height) scroller.scrollTop += rr.top - (sr.top + sr.height / 2); }
  };
  document.addEventListener('selectionchange', onSel);
  body.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const li = t.closest('li'); if (li && li.parentElement?.classList.contains('cl') && e.offsetX < 0 + 24 && t === li) { li.dataset.checked = li.dataset.checked === '1' ? '0' : '1'; onInput(); return; }
    const a = t.closest('a'); if (a && (e.ctrlKey || e.metaKey)) { const to = a.getAttribute('href') ?? ''; if (to[0] === '#') { e.preventDefault(); body.querySelector(`[id="${to.slice(1).replace(/\W/g, '')}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; } window.open(a.getAttribute('href') ?? '', '_blank', 'noopener'); return; }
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
  function imgSelect(img: HTMLImageElement | null) {
    body.querySelectorAll('img.selimg').forEach((x) => x.classList.remove('selimg')); const had = curImg; curImg = img; if (!img) { imgBar.hidden = true; if (had) drawTabs(); return; }
    const i: HTMLImageElement = img;
    i.classList.add('selimg'); const set = (w: number) => { i.removeAttribute('height'); i.setAttribute('width', String(Math.round(w))); i.style.height = ''; onInput(); placeImgBar(); };
    imgBar.replaceChildren(...([['25%', .25], ['50%', .5], ['75%', .75], ['Full', 1]] as const).map(([l, k]) => h('button.chip', { type: 'button', title: `${l} of the page width`, onclick: () => set(body.clientWidth * k) }, l)), h('i.rsep'),
      ...([['imgInline', 'In line', 'inline'], ['wrapL', 'Wrap, left side', 'wrapL'], ['imgCenter', 'Centre', 'center'], ['wrapR', 'Wrap, right side', 'wrapR']] as const).map(([ic, t, v]) => tb(ic, t, () => { O.imgAlign(i, v); onInput(); placeImgBar(); })), h('i.rsep'),
      tb('alt', 'Description for screen readers', altGo), tb('trash', 'Delete picture', delPic));
    imgBar.hidden = false; placeImgBar(); drawTabs();
  }
  const delPic = () => { const i = curImg; if (!i) return; const p = i.parentElement; i.remove(); if (p && p !== body && !p.childNodes.length) p.append(h('br')); imgSelect(null); onInput(); };
  function placeImgBar() { if (!curImg || imgBar.hidden) return; const r = curImg.getBoundingClientRect(), b = root.getBoundingClientRect(), t = scroller.getBoundingClientRect().top - b.top; imgBar.style.left = Math.max(8, Math.min(r.left - b.left, b.width - imgBar.offsetWidth - 8)) + 'px'; imgBar.style.top = Math.max(t + 6, r.top - b.top - 46) + 'px'; }
  body.addEventListener('keydown', (e) => { if (curImg && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); delPic(); } else if (curImg && e.key.length > 1 && e.key !== 'Shift') imgSelect(null); });
  const onResize = () => { doZoom(); fit(panels.firstElementChild as HTMLElement); placeImgBar(); };
  window.addEventListener('resize', onResize);
  scroller.addEventListener('scroll', placeImgBar);
  // drag corner to resize
  let drag: { x: number; w: number; img: HTMLImageElement } | null = null;
  body.addEventListener('pointerdown', (e) => { const t = e.target as HTMLElement; if (t.tagName === 'IMG' && (t as HTMLImageElement).classList.contains('selimg')) { const r = t.getBoundingClientRect(); if (e.clientX > r.right - 18 && e.clientY > r.bottom - 18) { drag = { x: e.clientX, w: r.width / (parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1), img: t as HTMLImageElement }; e.preventDefault(); (t as HTMLElement).setPointerCapture?.(e.pointerId); } } });
  window.addEventListener('pointermove', (e) => { if (!drag) return; const z = parseFloat((wrap.style as unknown as Record<string, string>).zoom) || 1; drag.img.removeAttribute('height'); drag.img.style.height = ''; drag.img.setAttribute('width', String(Math.max(24, Math.round(drag.w + (e.clientX - drag.x) / z)))); });
  window.addEventListener('pointerup', () => { if (drag) { drag = null; onInput(); } });

  // ---------- assemble ----------
  root.replaceChildren(top, h('div.ribbon', tabRow, h('div.rcard', panels, foldBtn)), h('div.edbody', scroller, findBar, sideBox), statusBar, slash, imgBar, leave, pickPics, swapPic, pageStyle);
  root.classList.add('ed');
  document.title = `${doc.title} - MeeDoc`;
  const offGroups = watchGroups(); if (localStorage.getItem('meedoc.ribbon') === '0') foldRibbon(true);
  if (matchMedia('(max-width:640px)').matches) paper.classList.add('web'); // readable text on phones; Page view shows the sheet
  drawTabs(); applyPage(); renderSide(); void document.fonts?.ready.then(() => { paginate(); fit(panels.firstElementChild as HTMLElement); });
  const ro = new ResizeObserver(() => { doZoom(); placeImgBar(); }); ro.observe(scroller); const rp = new ResizeObserver(() => fit(panels.firstElementChild as HTMLElement)); rp.observe(panels);
  document.execCommand('styleWithCSS', false, 'true'); document.execCommand('defaultParagraphSeparator', false, 'p');
  setTimeout(() => { if (!/^(<p><br><\/p>)?$/.test(doc.html)) return; ed.focus(); }, 50);
  const bye = () => { if (dirtyHtml) { doc.html = serialize(); doc.updated = Date.now(); void host.save(doc); } };
  window.addEventListener('beforeunload', bye);
  return {
    /** Another device saved this document: show that copy, unless something here is not saved yet. */
    reload(d: DocRec) { if (dirtyHtml || recT || d.html === doc.html && d.title === doc.title && JSON.stringify(d.page) === JSON.stringify(doc.page)) return; Object.assign(doc, d); ed.comments = doc.comments; title.value = doc.title; const y = scroller.scrollTop; imgSelect(null); body.innerHTML = doc.html; lock(); applyPage(); scroller.scrollTop = y; clearTimeout(recT); recT = 0; hist.push(take()); hi = hist.length - 1; paintUndo(); renderSide(); toast('Updated from your other device.'); },
    flush: () => commit(), tab: (t: string) => { showTab(t); },
    destroy(keep = true) { if (keep) bye(); save.cancel(); snap.cancel(); offDrive(); offGroups(); ro.disconnect(); rp.disconnect(); clearTimeout(recT); spellSoon.cancel(); marksIn?.delete('spell'); cancelAnimationFrame(zRaf); document.removeEventListener('wheel', onWheel); if (apple) for (const k of ['gesturestart', 'gesturechange']) document.removeEventListener(k, gesture); document.removeEventListener('selectionchange', onSel); document.removeEventListener('keydown', docKeys); window.removeEventListener('resize', onResize); pgStyle.remove(); clearTimeout(pgT); window.removeEventListener('beforeunload', bye); closePop(); (window as unknown as { speechSynthesis?: SpeechSynthesis }).speechSynthesis?.cancel(); root.classList.remove('ed', 'focus', 'typewriter', 'hasside'); },
  };
}

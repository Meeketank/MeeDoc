import { h, toast } from '../ui/dom';
import { modal, icon } from './ui';
import { EMOJI, SYMBOLS, SHORTCUTS, LANGS, MARGINS, THEMES } from './data';
import { SHAPES, shapeUri, equationHtml } from './gen';
import { DEFAULT_PAGE, SIZES as PSIZES, type PageSetup } from '../io/page';
import { countWords, type DocRec } from '../store';

export const field = (label: string, input: HTMLElement) => h('label.afield', h('span', label), input);

export function linkDialog(selected: string, run: (url: string, text: string) => void) {
  const url = h('input', { type: 'url', placeholder: 'https://', autocomplete: 'off' }) as HTMLInputElement, text = h('input', { type: 'text', value: selected, placeholder: 'Text to show' }) as HTMLInputElement;
  modal('Insert link', h('div', field('Address', url), selected ? null : field('Text', text)), [{ label: 'Cancel' }, { label: 'Insert', primary: true, run: () => { if (!url.value.trim()) { toast('Type a web address.', 'err'); return false; } run(url.value.trim(), text.value); } }]);
}
export function imageDialog(onFiles: (f: File[]) => void, onUrl: (u: string) => void) {
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, onchange: () => { if (file.files?.length) { onFiles(Array.from(file.files)); close(); } } }) as HTMLInputElement;
  const url = h('input', { type: 'url', placeholder: 'https://example.com/picture.png' }) as HTMLInputElement;
  const close = modal('Insert picture', h('div', h('p.hint', 'You can also paste or drag pictures straight into the page.'), field('From this device', file), field('From a web address', url)), [{ label: 'Cancel' }, { label: 'Insert link', primary: true, run: () => { if (url.value.trim()) onUrl(url.value.trim()); } }]);
}
export function charDialog(kind: 'emoji' | 'symbol', insert: (s: string) => void) {
  const src = kind === 'emoji' ? EMOJI : SYMBOLS; let tab = Object.keys(src)[0]!;
  const grid = h('div.chargrid'), tabs = h('div.tabs');
  const draw = () => { tabs.replaceChildren(...Object.keys(src).map((k) => h('button.tab' + (k === tab ? '.on' : ''), { type: 'button', onclick: () => { tab = k; draw(); } }, k))); const chars = kind === 'emoji' ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(src[tab]!), (s) => s.segment) : src[tab]!.split(' '); grid.replaceChildren(...chars.map((c) => h('button.ch', { type: 'button', onclick: () => insert(c) }, c))); };
  draw(); modal(kind === 'emoji' ? 'Emoji' : 'Symbols', h('div', tabs, grid, h('p.hint', 'Click to insert. The window stays open so you can add several.')), [{ label: 'Done', primary: true }]);
}
export function equationDialog(initial: string, run: (html: string) => void) {
  const ta = h('textarea', { rows: 3, placeholder: 'x^2 + y^2 = r^2, \\frac{a}{b}, \\sqrt{x}, \\alpha + \\beta, \\sum_{i=1}^{n} i', value: initial }) as HTMLTextAreaElement;
  const prev = h('div.eqprev'); const upd = () => { prev.innerHTML = ta.value.trim() ? equationHtml(ta.value).replace('&nbsp;', '') : '<span class="muted">Preview shows here</span>'; };
  ta.oninput = upd; upd();
  modal('Equation', h('div', field('Type it like LaTeX', ta), prev, h('p.hint', 'Fractions \\frac{a}{b}, roots \\sqrt{x}, powers x^2, subscripts x_i, Greek \\alpha, symbols \\times \\leq \\infty \\sum \\int.')), [{ label: 'Cancel' }, { label: initial ? 'Update' : 'Insert', primary: true, run: () => { if (!ta.value.trim()) return false; run(equationHtml(ta.value)); } }]);
}
export function shapeDialog(run: (uri: string, name: string) => void) {
  let fill = '#2563eb', stroke = '#1e3a8a';
  const grid = h('div.shapegrid'); const fi = h('input', { type: 'color', value: fill, oninput: () => { fill = fi.value; draw(); } }) as HTMLInputElement, si = h('input', { type: 'color', value: stroke, oninput: () => { stroke = si.value; draw(); } }) as HTMLInputElement;
  const draw = () => grid.replaceChildren(...SHAPES.map((s) => h('button.shape', { type: 'button', title: s.name, onclick: () => { run(shapeUri(s.id, fill, stroke), s.name); close(); } }, h('img', { src: shapeUri(s.id, fill, stroke), alt: s.name, width: 72, height: 48 }), h('span', s.name))));
  draw(); const close = modal('Shapes', h('div', h('div.row2', field('Fill', fi), field('Outline', si)), grid), [{ label: 'Close' }]);
}
export function shortcutsDialog() { modal('Keyboard shortcuts', h('table.kbtable', h('tbody', ...SHORTCUTS.map(([a, b]) => h('tr', h('td', a), h('td', h('kbd', b)))))), [{ label: 'Close', primary: true }]); }
export function countDialog(text: string, sel: string) {
  const f = (t: string) => ({ w: countWords(t), c: t.length, cn: t.replace(/\s/g, '').length, p: t.split(/\n{2,}|\n/).filter((x) => x.trim()).length, s: (t.match(/[.!?।]+(\s|$)/g) ?? []).length });
  const a = f(text), b = sel ? f(sel) : null; const row = (l: string, k: keyof typeof a) => h('tr', h('td', l), h('td', String(a[k])), b ? h('td', String(b[k])) : null);
  modal('Word count', h('table.kbtable', h('thead', h('tr', h('th', ''), h('th', 'Document'), b ? h('th', 'Selection') : null)), h('tbody', row('Words', 'w'), row('Characters (with spaces)', 'c'), row('Characters (no spaces)', 'cn'), row('Paragraphs', 'p'), row('Sentences', 's'), h('tr', h('td', 'Reading time'), h('td', `${Math.max(1, Math.round(a.w / 220))} min`), b ? h('td', '') : null))), [{ label: 'Close', primary: true }]);
}
export function headerFooterDialog(p: PageSetup, apply: (h: string, f: string, n: boolean) => void) {
  const hd = h('input', { type: 'text', value: p.header, placeholder: 'For example {title}' }) as HTMLInputElement, ft = h('input', { type: 'text', value: p.footer, placeholder: 'For example {date}' }) as HTMLInputElement, nums = h('input', { type: 'checkbox', checked: p.pageNumbers }) as HTMLInputElement;
  modal('Header and footer', h('div', field('Header (top of every page)', hd), field('Footer (bottom of every page)', ft), h('label.chk', nums, h('span', 'Show page numbers in the footer')), h('p.hint', 'Use {title} for the document name and {date} for today. They print on every page and are saved into Word and PDF files.')), [{ label: 'Cancel' }, { label: 'Apply', primary: true, run: () => apply(hd.value, ft.value, nums.checked) }]);
}
export function pageDialog(p: PageSetup, apply: (n: PageSetup) => void) {
  const n: PageSetup = { ...p, margin: { ...p.margin } };
  const size = h('select', { onchange: () => { n.size = size.value as PageSetup['size']; } }, ...Object.keys(PSIZES).map((k) => h('option', { value: k, selected: k === n.size }, k))) as HTMLSelectElement;
  const orient = h('select', { onchange: () => { n.landscape = orient.value === 'l'; } }, h('option', { value: 'p', selected: !n.landscape }, 'Portrait'), h('option', { value: 'l', selected: n.landscape }, 'Landscape')) as HTMLSelectElement;
  const m = (k: 't' | 'r' | 'b' | 'l', label: string) => field(label, h('input', { type: 'number', step: '0.1', min: '0', max: '10', value: String(n.margin[k]), oninput: (e: Event) => { n.margin[k] = Math.max(0, Math.min(10, +(e.target as HTMLInputElement).value || 0)); } }));
  const cols = h('select', { onchange: () => { n.cols = +cols.value; } }, ...[1, 2, 3, 4].map((c) => h('option', { value: c, selected: c === n.cols }, `${c} column${c > 1 ? 's' : ''}`))) as HTMLSelectElement;
  const color = h('input', { type: 'color', value: n.color, oninput: () => { n.color = color.value; } }) as HTMLInputElement;
  const wm = h('input', { type: 'text', value: n.watermark, maxLength: 40, placeholder: 'For example DRAFT', oninput: () => { n.watermark = wm.value; } }) as HTMLInputElement;
  const border = h('input', { type: 'checkbox', checked: n.border, onchange: () => { n.border = border.checked; } }) as HTMLInputElement;
  const presets = h('div.chips', ...Object.entries(MARGINS).map(([k, v]) => h('button.chip', { type: 'button', onclick: () => { [n.margin.t, n.margin.r, n.margin.b, n.margin.l] = v; modalClose(); pageDialog(n, apply); } }, k)));
  const modalClose = modal('Page setup', h('div', h('div.row2', field('Paper size', size), field('Orientation', orient)), presets, h('div.row4', m('t', 'Top (cm)'), m('b', 'Bottom (cm)'), m('l', 'Left (cm)'), m('r', 'Right (cm)')), h('div.row2', field('Columns', cols), field('Page colour', color)), field('Watermark text', wm), h('label.chk', border, h('span', 'Draw a border around the page'))), [{ label: 'Cancel' }, { label: 'Apply', primary: true, run: () => apply(n) }]);
}
export function themeDialog(apply: (t: (typeof THEMES)[number]) => void) {
  modal('Document theme', h('div.themegrid', ...THEMES.map((t) => h('button.theme', { type: 'button', style: { background: t.color, color: t.color === '#16181d' ? '#e9ecef' : '#1f2937' }, onclick: () => { apply(t); toast(`${t.name} theme applied.`); } }, h('b', { style: { fontFamily: t.head, color: t.accent } }, 'Aa'), h('span', { style: { fontFamily: t.font } }, t.name), h('i', { style: { background: t.accent } })))), [{ label: 'Close', primary: true }]);
}
export function propsDialog(d: DocRec, apply: (title: string, lang: string, rtl: boolean) => void) {
  const title = h('input', { type: 'text', value: d.title, maxLength: 200 }) as HTMLInputElement, lang = h('select', ...LANGS.map(([c, n]) => h('option', { value: c, selected: c === d.page.lang }, n))) as HTMLSelectElement, rtl = h('input', { type: 'checkbox', checked: d.page.rtl }) as HTMLInputElement;
  modal('Document properties', h('div', field('Title', title), field('Language (spelling, dictation, read aloud)', lang), h('label.chk', rtl, h('span', 'Right to left writing (Arabic, Urdu, Hebrew)')), h('p.hint', `Created ${new Date(d.created).toLocaleString()} · Last edit ${new Date(d.updated).toLocaleString()} · ${d.words} words`)), [{ label: 'Cancel' }, { label: 'Save', primary: true, run: () => apply(title.value.trim() || 'Untitled document', lang.value, rtl.checked) }]);
}
export const defaults = () => ({ ...DEFAULT_PAGE, margin: { ...DEFAULT_PAGE.margin } });
export { icon };

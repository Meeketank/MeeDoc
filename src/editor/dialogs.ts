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
export function headerFooterDialog(p: PageSetup, apply: (h: string, f: string, n: boolean, first: boolean) => void) {
  const hd = h('input', { type: 'text', value: p.header, placeholder: 'For example {title}' }) as HTMLInputElement, ft = h('input', { type: 'text', value: p.footer, placeholder: 'For example {date}' }) as HTMLInputElement, nums = h('input', { type: 'checkbox', checked: p.pageNumbers }) as HTMLInputElement, first = h('input', { type: 'checkbox', checked: !!p.firstPlain }) as HTMLInputElement;
  modal('Header and footer', h('div', field('Header (top of every page)', hd), field('Footer (bottom of every page)', ft), h('label.chk', nums, h('span', 'Show page numbers in the footer')), h('label.chk', first, h('span', 'Leave the first page without header and footer')), h('p.hint', 'Use {title} for the document name and {date} for today. They print on every page and are saved into Word and PDF files.')), [{ label: 'Cancel' }, { label: 'Apply', primary: true, run: () => apply(hd.value, ft.value, nums.checked, first.checked) }]);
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

const sel = (opts: [string, string][], v = '') => { const s = h('select', ...opts.map(([a, b]) => h('option', { value: a, selected: a === v }, b))) as HTMLSelectElement; return s; };
const inp = (type: string, v = '', extra: Record<string, unknown> = {}) => h('input', { type, value: v, ...extra }) as HTMLInputElement;

/** Word-style Font dialog (Ctrl D). Returns inline CSS for a span around the selection. */
export function fontDialog(fonts: string[], run: (css: Record<string, string>) => void) {
  const fam = inp('text', '', { list: 'fdl', placeholder: 'Keep current' }); const dl = h('datalist', { id: 'fdl' }, ...fonts.map((f) => h('option', { value: f })));
  const size = inp('number', '', { min: '1', max: '400', step: '0.5', placeholder: 'Keep' });
  const style = sel([['', 'Keep'], ['n', 'Regular'], ['b', 'Bold'], ['i', 'Italic'], ['bi', 'Bold italic']]);
  const ul = sel([['', 'Keep'], ['none', 'None'], ['solid', 'Single'], ['double', 'Double'], ['dotted', 'Dotted'], ['dashed', 'Dashed'], ['wavy', 'Wavy']]);
  const col = inp('color', '#000000'); const useCol = inp('checkbox');
  const caps = sel([['', 'Keep'], ['none', 'Normal'], ['upper', 'All caps'], ['small', 'Small caps']]);
  const sp = inp('number', '', { step: '0.1', placeholder: 'pt, e.g. 1.5' });
  const eff = sel([['', 'Keep'], ['none', 'None'], ['shadow', 'Shadow'], ['glow', 'Glow'], ['emboss', 'Outline']]);
  const strike = sel([['', 'Keep'], ['no', 'Off'], ['yes', 'On']]);
  modal('Font', h('div.afields', dl, field('Font', fam), field('Size (pt)', size), field('Style', style), field('Underline', ul), h('label.afield', h('span', 'Colour'), h('div.inl', col, h('label', useCol, 'Apply colour'))), field('Case', caps), field('Letter spacing', sp), field('Strikethrough', strike), field('Effect', eff)), [{ label: 'Cancel' }, { label: 'Apply', primary: true, run: () => {
    const c: Record<string, string> = {};
    if (fam.value.trim()) c.fontFamily = fam.value.trim(); if (+size.value > 0) c.fontSize = `${+size.value}pt`;
    if (style.value) { c.fontWeight = style.value.includes('b') ? 'bold' : 'normal'; c.fontStyle = style.value.includes('i') ? 'italic' : 'normal'; }
    if (ul.value) { c.textDecorationLine = ul.value === 'none' ? 'none' : 'underline'; if (ul.value !== 'none' && ul.value !== 'solid') c.textDecorationStyle = ul.value; }
    if (strike.value === 'yes') c.textDecorationLine = (c.textDecorationLine && c.textDecorationLine !== 'none' ? c.textDecorationLine + ' ' : '') + 'line-through';
    if (useCol.checked) c.color = col.value;
    if (caps.value) { c.textTransform = caps.value === 'upper' ? 'uppercase' : 'none'; c.fontVariantCaps = caps.value === 'small' ? 'small-caps' : 'normal'; }
    if (sp.value) c.letterSpacing = `${+sp.value}pt`;
    if (eff.value) c.textShadow = eff.value === 'shadow' ? '2px 2px 3px rgba(0,0,0,.4)' : eff.value === 'glow' ? '0 0 8px #60a5fa' : eff.value === 'emboss' ? '1px 1px 0 #fff, -1px -1px 0 #888' : 'none';
    run(c);
  } }]);
}

/** Word-style Paragraph dialog. Lengths in pt, line spacing as a multiple. */
export function paragraphDialog(run: (css: Record<string, string>) => void) {
  const al = sel([['', 'Keep'], ['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['justify', 'Justified']]);
  const n = (ph: string) => inp('number', '', { step: '1', placeholder: ph });
  const l = n('pt'), r = n('pt'), first = n('pt, negative = hanging'), b = n('pt'), a = n('pt'), ls = inp('number', '', { step: '0.05', min: '0.5', max: '5', placeholder: 'e.g. 1.15' });
  const bg = inp('color', '#ffffff'), useBg = inp('checkbox'); const bd = sel([['', 'Keep'], ['none', 'None'], ['1px solid #64748b', 'Box'], ['2px solid #2563eb', 'Blue box']]);
  modal('Paragraph', h('div.afields', field('Alignment', al), field('Indent left', l), field('Indent right', r), field('First line indent', first), field('Space before', b), field('Space after', a), field('Line spacing', ls), h('label.afield', h('span', 'Shading'), h('div.inl', bg, h('label', useBg, 'Apply'))), field('Border', bd)), [{ label: 'Cancel' }, { label: 'Apply', primary: true, run: () => {
    const c: Record<string, string> = {}; const pt = (x: HTMLInputElement) => x.value !== '' && !Number.isNaN(+x.value);
    if (al.value) c.textAlign = al.value; if (pt(l)) c.marginLeft = `${+l.value}pt`; if (pt(r)) c.marginRight = `${+r.value}pt`; if (pt(first)) c.textIndent = `${+first.value}pt`;
    if (pt(b)) c.marginTop = `${+b.value}pt`; if (pt(a)) c.marginBottom = `${+a.value}pt`; if (+ls.value > 0) c.lineHeight = String(+ls.value);
    if (useBg.checked) c.backgroundColor = bg.value; if (bd.value) c.border = bd.value === 'none' ? 'none' : bd.value; if (bd.value && bd.value !== 'none') c.padding = '4px 8px';
    run(c);
  } }]);
}

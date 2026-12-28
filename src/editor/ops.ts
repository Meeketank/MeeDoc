// Editing operations that act on the page element. UI-free, so the ribbon, slash menu and shortcuts share them.
import { toast } from '../ui/dom';
import { sanitizeHtml } from '../io/sanitize';
import { fontStack } from '../io/fonts';
import { uid, type Comment } from '../store';

export type Ed = { el: HTMLElement; changed(): void; focus(): void; restore(): void; comments: Comment[]; author: string };

export const BLOCK_SEL = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,div:not(.pb):not(.toc):not(.callout)';
const isLeaf = (b: Element) => !b.querySelector(BLOCK_SEL);

export function selRange(ed: Ed): Range | null { const s = getSelection(); if (!s?.rangeCount) return null; const r = s.getRangeAt(0); return ed.el.contains(r.commonAncestorContainer) ? r : null; }
export function selBlocks(ed: Ed): HTMLElement[] {
  const r = selRange(ed); if (!r) return [];
  const all = Array.from(ed.el.querySelectorAll<HTMLElement>(BLOCK_SEL)).filter((b) => isLeaf(b) && r.intersectsNode(b));
  if (all.length) return all;
  let n: Node | null = r.startContainer; while (n && n !== ed.el) { if (n.nodeType === 1 && (n as HTMLElement).matches(BLOCK_SEL)) return [n as HTMLElement]; n = n.parentNode; }
  return [];
}
export function exec(ed: Ed, cmd: string, val?: string) { ed.restore(); document.execCommand('styleWithCSS', false, 'true'); document.execCommand(cmd, false, val); ed.changed(); }
export function insertHtml(ed: Ed, html: string) { ed.restore(); document.execCommand('insertHTML', false, html); ed.changed(); }
/** Puts inline marks (footnotes, citations, equations) in exactly as written. insertHTML would rewrite them as styled spans at the edge of a paragraph. */
export function insertInline(ed: Ed, html: string) {
  ed.restore(); const r = selRange(ed); if (!r) return; r.deleteContents();
  const box = (r.startContainer.nodeType === 1 ? r.startContainer as Element : r.startContainer.parentElement)!;
  if (box === ed.el) { const at = ed.el.childNodes[r.startOffset] ?? ed.el.lastChild; let p = at && at.nodeType === 1 && /^(P|H[1-6]|LI|BLOCKQUOTE)$/.test(at.nodeName) ? at as Element : null; if (!p) { p = document.createElement('p'); ed.el.insertBefore(p, at && r.startOffset < ed.el.childNodes.length ? at : null); } r.selectNodeContents(p); r.collapse(true); }
  const t = document.createElement('template'); t.innerHTML = html; const last = t.content.lastChild!; const br = r.startContainer.childNodes.length === 1 && r.startContainer.firstChild!.nodeName === 'BR' ? r.startContainer.firstChild as Element : null;
  r.insertNode(t.content); br?.remove(); r.setStartAfter(last); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); ed.changed();
}

export function setFont(ed: Ed, name: string) { exec(ed, 'fontName', fontStack(name)); }
export function setSize(ed: Ed, pt: number) {
  ed.restore();
  const r = selRange(ed); if (!r) return;
  if (r.collapsed) { // size for what you type next
    document.execCommand('styleWithCSS', false, 'true'); document.execCommand('fontSize', false, '7');
  } else { document.execCommand('styleWithCSS', false, 'true'); document.execCommand('fontSize', false, '7'); }
  ed.el.querySelectorAll<HTMLElement>('font[size="7"], [style*="xxx-large"], [style*="-webkit-xxx-large"]').forEach((n) => { n.removeAttribute('size'); n.style.fontSize = pt + 'pt'; if (n.tagName === 'FONT') { const sp = document.createElement('span'); sp.setAttribute('style', n.getAttribute('style') ?? ''); sp.append(...Array.from(n.childNodes)); n.replaceWith(sp); } });
  ed.changed();
}
export function currentSizePt(ed: Ed): number | null { const s = getSelection(); const n = s?.anchorNode; if (!n || !ed.el.contains(n)) return null; const e = n.nodeType === 1 ? (n as HTMLElement) : n.parentElement; if (!e) return null; return Math.round(parseFloat(getComputedStyle(e).fontSize) * 0.75 * 2) / 2; }
export function currentFont(ed: Ed): string { const s = getSelection(); const n = s?.anchorNode; if (!n || !ed.el.contains(n)) return ''; const e = n.nodeType === 1 ? (n as HTMLElement) : n.parentElement; return e ? getComputedStyle(e).fontFamily.split(',')[0]!.replace(/["']/g, '').trim() : ''; }

export function changeCase(ed: Ed, how: 'upper' | 'lower' | 'title' | 'sentence') {
  ed.restore(); const r = selRange(ed); if (!r || r.collapsed) { toast('Select some text first.', 'err'); return; }
  const f = (t: string) => how === 'upper' ? t.toUpperCase() : how === 'lower' ? t.toLowerCase() : how === 'title' ? t.toLowerCase().replace(/(^|[\s(["'—-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : t.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  document.execCommand('insertText', false, f(r.toString())); ed.changed();
}
export function setBlockStyle(ed: Ed, kind: string) {
  ed.restore();
  for (const b of selBlocks(ed)) { b.removeAttribute('data-t'); }
  if (/^h[1-6]$/.test(kind)) exec(ed, 'formatBlock', kind);
  else if (kind === 'quote') exec(ed, 'formatBlock', 'blockquote');
  else if (kind === 'code') exec(ed, 'formatBlock', 'pre');
  else { exec(ed, 'formatBlock', 'p'); if (kind === 'title' || kind === 'subtitle') for (const b of selBlocks(ed)) b.setAttribute('data-t', kind); }
  ed.changed();
}
export function currentBlockStyle(ed: Ed): string {
  const b = selBlocks(ed)[0]; if (!b) return 'Normal';
  if (b.dataset.t === 'title') return 'Title'; if (b.dataset.t === 'subtitle') return 'Subtitle';
  const t = b.tagName; if (/^H[1-6]$/.test(t)) return 'Heading ' + t[1]; if (t === 'BLOCKQUOTE') return 'Quote'; if (t === 'PRE') return 'Code';
  const up = b.closest('blockquote'); if (up) return 'Quote'; return 'Normal';
}
export function setBlockCss(ed: Ed, prop: string, val: string) { ed.restore(); for (const b of selBlocks(ed)) (b.style as unknown as Record<string, string>)[prop] = val; ed.changed(); }
export function toggleChecklist(ed: Ed) {
  ed.restore();
  const li = selBlocks(ed)[0]?.closest('li');
  if (li?.parentElement?.classList.contains('cl')) { exec(ed, 'insertUnorderedList'); return; }
  if (!li) exec(ed, 'insertUnorderedList');
  const ul = selBlocks(ed)[0]?.closest('ul'); if (!ul) return;
  ul.classList.add('cl'); ul.querySelectorAll(':scope > li').forEach((l) => { if (!l.hasAttribute('data-checked')) l.setAttribute('data-checked', '0'); });
  ed.changed();
}
export function setDirection(ed: Ed, dir: 'ltr' | 'rtl') { ed.restore(); for (const b of selBlocks(ed)) { b.dir = dir; b.style.textAlign = dir === 'rtl' ? 'right' : 'left'; } ed.changed(); }

// ---------- links ----------
export function insertLink(ed: Ed, url: string, text?: string) {
  ed.restore();
  if (!/^(https?:|mailto:|tel:|#)/i.test(url)) url = /^[\w.+-]+@[\w-]+\.[\w.]+$/.test(url) ? 'mailto:' + url : 'https://' + url.replace(/^\/+/, '');
  const r = selRange(ed);
  if (r && !r.collapsed) exec(ed, 'createLink', url);
  else insertHtml(ed, `<a href="${url.replace(/"/g, '&quot;')}">${(text || url).replace(/</g, '&lt;')}</a>&nbsp;`);
  ed.el.querySelectorAll('a[href]').forEach((a) => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
  ed.changed();
}

// ---------- images ----------
export async function fileToImage(file: File, max = 1600): Promise<string> {
  const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  if (/svg|gif/.test(file.type) || file.size < 300_000) return data;
  const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = data; });
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); if (k === 1 && file.size < 1_500_000) return data;
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.86);
}
export async function insertImageFiles(ed: Ed, files: File[]) {
  for (const f of files) {
    if (!/^image\//.test(f.type)) continue;
    try { const src = await fileToImage(f); const im = new Image(); await new Promise((r) => { im.onload = r; im.onerror = r; im.src = src; }); const w = Math.min(560, im.naturalWidth || 400); insertHtml(ed, `<img src="${src}" alt="" width="${w}" style="max-width: 100%">`); } catch { toast('That picture could not be read.', 'err'); }
  }
}
export function insertImageUrl(ed: Ed, url: string) { if (!/^https:\/\//i.test(url)) { toast('Use a picture link that starts with https://', 'err'); return; } insertHtml(ed, `<img src="${url.replace(/"/g, '&quot;')}" alt="" width="480" style="max-width: 100%">`); }
export function imgAlign(img: HTMLImageElement, how: 'inline' | 'left' | 'center' | 'right' | 'wrapL' | 'wrapR') {
  img.style.float = ''; img.style.display = ''; img.style.margin = '';
  if (how === 'center') { img.style.display = 'block'; img.style.margin = '8px auto'; }
  else if (how === 'left') { img.style.display = 'block'; img.style.margin = '8px auto 8px 0'; }
  else if (how === 'right') { img.style.display = 'block'; img.style.margin = '8px 0 8px auto'; }
  else if (how === 'wrapL') { img.style.float = 'left'; img.style.margin = '4px 14px 8px 0'; }
  else if (how === 'wrapR') { img.style.float = 'right'; img.style.margin = '4px 0 8px 14px'; }
}

// ---------- tables ----------
export function tableHtml(rows: number, cols: number, header = true) {
  const cell = (tag: string) => `<${tag}>${'<br>'}</${tag}>`;
  return `<table style="width: 100%"><tbody>${Array.from({ length: rows }, (_, r) => `<tr>${Array.from({ length: cols }, () => cell(header && r === 0 ? 'th' : 'td')).join('')}</tr>`).join('')}</tbody></table><p><br></p>`;
}
export function insertTable(ed: Ed, rows: number, cols: number) {
  insertHtml(ed, tableHtml(rows, cols).replace('<table ', '<table data-new="1" '));
  const t = ed.el.querySelector('table[data-new]'); if (!t) return; t.removeAttribute('data-new');
  const c = t.querySelector('th,td'); if (c) { const r = document.createRange(); r.selectNodeContents(c); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); }
}
export const cellOf = (n: Node | null): HTMLTableCellElement | null => { let e: Node | null = n; while (e) { if (e.nodeType === 1 && /^(TD|TH)$/.test((e as Element).tagName)) return e as HTMLTableCellElement; e = e.parentNode; } return null; };
export function curCell(ed: Ed): HTMLTableCellElement | null { const s = getSelection(); const c = cellOf(s?.anchorNode ?? null); return c && ed.el.contains(c) ? c : null; }
const colIndex = (c: HTMLTableCellElement) => { let i = 0; for (const x of Array.from(c.parentElement!.children)) { if (x === c) break; i += (x as HTMLTableCellElement).colSpan; } return i; };
export function tableOp(ed: Ed, op: string) {
  ed.restore(); const c = curCell(ed); if (!c) return;
  const tr = c.parentElement as HTMLTableRowElement, t = c.closest('table')!, rows = Array.from(t.rows);
  const blank = (src: HTMLTableCellElement) => { const n = document.createElement(src.tagName.toLowerCase()) as HTMLTableCellElement; n.innerHTML = '<br>'; const bg = src.style.backgroundColor; if (bg && src.tagName === 'TD') n.style.backgroundColor = bg; return n; };
  const ci = colIndex(c);
  if (op === 'rowAbove' || op === 'rowBelow') { const n = document.createElement('tr'); Array.from(tr.cells).forEach((x) => n.append(blank(x))); tr.parentElement!.insertBefore(n, op === 'rowAbove' ? tr : tr.nextSibling); }
  else if (op === 'colLeft' || op === 'colRight') rows.forEach((r) => { let i = 0, ref: HTMLTableCellElement | null = null; for (const x of Array.from(r.cells)) { if (i + x.colSpan > ci) { ref = x; break; } i += x.colSpan; } if (ref) ref.parentElement!.insertBefore(blank(ref), op === 'colLeft' ? ref : ref.nextSibling); });
  else if (op === 'delRow') { if (rows.length <= 1) t.remove(); else tr.remove(); }
  else if (op === 'delCol') rows.forEach((r) => { let i = 0; for (const x of Array.from(r.cells)) { if (i + x.colSpan > ci) { if (x.colSpan > 1) x.colSpan--; else x.remove(); break; } i += x.colSpan; } if (!r.cells.length) r.remove(); });
  else if (op === 'delTable') t.remove();
  else if (op === 'mergeRight') { const nx = c.nextElementSibling as HTMLTableCellElement | null; if (nx) { c.colSpan += nx.colSpan; if (nx.textContent?.trim()) c.append(document.createElement('br'), ...Array.from(nx.childNodes)); nx.remove(); } else { toast('There is no cell on the right to merge with.', 'err'); return; } }
  else if (op === 'mergeDown') { const nr = tr.nextElementSibling as HTMLTableRowElement | null; const below = nr && Array.from(nr.cells).find((x) => colIndex(x) === ci); if (below && below.colSpan === c.colSpan) { c.rowSpan += below.rowSpan; if (below.textContent?.trim()) c.append(document.createElement('br'), ...Array.from(below.childNodes)); below.remove(); } else { toast('There is no matching cell below to merge with.', 'err'); return; } }
  else if (op === 'split') { const rs = c.rowSpan, cs = c.colSpan; c.rowSpan = 1; c.colSpan = 1; for (let k = 1; k < cs; k++) c.after(blank(c)); for (let k = 1; k < rs; k++) { const r2 = rows[tr.rowIndex + k]; if (!r2) break; let pos = 0, ref: HTMLTableCellElement | null = null; for (const x of Array.from(r2.cells)) { if (pos >= ci) { ref = x; break; } pos += x.colSpan; } for (let q = 0; q < cs; q++) r2.insertBefore(blank(c), ref); } }
  else if (op === 'header') { const first = rows[0]!; const toTh = !first.cells[0] || first.cells[0].tagName !== 'TH'; Array.from(first.cells).forEach((x) => { const n = document.createElement(toTh ? 'th' : 'td'); n.innerHTML = x.innerHTML; n.setAttribute('style', x.getAttribute('style') ?? ''); if (x.colSpan > 1) n.colSpan = x.colSpan; x.replaceWith(n); }); }
  ed.changed();
}
export function cellColor(ed: Ed, color: string | null) { ed.restore(); const c = curCell(ed); if (!c) return; const sel = getSelection(); const cells = new Set<HTMLTableCellElement>(); if (sel?.rangeCount) { const r = sel.getRangeAt(0); c.closest('table')!.querySelectorAll<HTMLTableCellElement>('td,th').forEach((x) => { if (r.intersectsNode(x)) cells.add(x); }); } if (!cells.size) cells.add(c); cells.forEach((x) => { x.style.backgroundColor = color ?? ''; }); ed.changed(); }
export function sortTable(ed: Ed, desc: boolean) {
  ed.restore(); const c = curCell(ed); if (!c) return; const t = c.closest('table')!, i = colIndex(c); const body = Array.from(t.rows); const hasHead = body[0]?.cells[0]?.tagName === 'TH'; const head = hasHead ? body.shift()! : null;
  if (body.some((r) => Array.from(r.cells).some((x) => x.colSpan > 1 || x.rowSpan > 1))) { toast('Split merged cells before sorting.', 'err'); return; }
  const val = (r: HTMLTableRowElement) => (r.cells[i]?.textContent ?? '').trim(); const num = (s: string) => parseFloat(s.replace(/[,\s₹$€£%]/g, ''));
  const numeric = body.every((r) => val(r) === '' || !isNaN(num(val(r))));
  body.sort((a, b) => (numeric ? num(val(a)) - num(val(b)) : val(a).localeCompare(val(b), undefined, { numeric: true, sensitivity: 'base' })) * (desc ? -1 : 1));
  const tb = (head?.parentElement ?? t.tBodies[0]!) as HTMLElement; body.forEach((r) => tb.append(r)); ed.changed();
}
export const TABLE_STYLES: Record<string, { head: string; headText: string; band?: string }> = {
  plain: { head: '', headText: '' }, blue: { head: '#1e3a8a', headText: '#ffffff', band: '#eff6ff' }, green: { head: '#2f9e44', headText: '#ffffff', band: '#ebfbee' },
  grape: { head: '#6741d9', headText: '#ffffff', band: '#f3f0ff' }, orange: { head: '#e8590c', headText: '#ffffff', band: '#fff4e6' }, dark: { head: '#212529', headText: '#ffffff', band: '#f1f3f5' }, pink: { head: '#c2255c', headText: '#ffffff', band: '#fff0f6' },
};
export function applyTableStyle(ed: Ed, name: string) {
  ed.restore(); const c = curCell(ed); if (!c) return; const t = c.closest('table')!, st = TABLE_STYLES[name]!;
  Array.from(t.rows).forEach((r, ri) => Array.from(r.cells).forEach((x) => { x.style.backgroundColor = ''; x.style.color = ''; if (ri === 0 && x.tagName === 'TH') { if (st.head) { x.style.backgroundColor = st.head; x.style.color = st.headText; } } else if (st.band && ri % 2 === 0) x.style.backgroundColor = st.band; }));
  ed.changed();
}
export function tableToChartData(t: HTMLTableElement) {
  const rows = Array.from(t.rows).map((r) => Array.from(r.cells).map((c) => (c.textContent ?? '').trim()));
  const head = rows[0] ?? [], body = rows.slice(1); const num = (s: string) => { const v = parseFloat(s.replace(/[,\s₹$€£%]/g, '')); return isNaN(v) ? 0 : v; };
  const labels = body.map((r) => r[0] ?? ''); const series = head.slice(1).map((name, k) => ({ name: name || `Series ${k + 1}`, v: body.map((r) => num(r[k + 1] ?? '')) }));
  return { labels, series };
}

// ---------- contents, notes ----------
export function updateToc(ed: Ed) {
  const heads = Array.from(ed.el.querySelectorAll<HTMLElement>('h1,h2,h3'));
  heads.forEach((h) => { if (!h.id) h.id = 'h' + uid().slice(0, 6); });
  ed.el.querySelectorAll<HTMLElement>('.toc').forEach((t) => { t.innerHTML = '<p><b>Contents</b></p>' + (heads.length ? heads.map((h) => `<p style="margin-left: ${(+h.tagName[1]! - 1) * 18}pt"><a href="#${h.id}">${(h.textContent ?? '').replace(/</g, '&lt;') || 'Untitled'}</a></p>`).join('') : '<p><i>Add headings and they appear here.</i></p>'); });
  ed.changed();
}
export function insertToc(ed: Ed) { insertHtml(ed, '<div class="toc" data-toc="1" contenteditable="false"></div><p><br></p>'); updateToc(ed); }
export function insertFootnote(ed: Ed, text: string) { insertInline(ed, `<sup class="fn" data-t="${text.replace(/"/g, '&quot;').replace(/</g, '&lt;')}" title="${text.replace(/"/g, '&quot;').replace(/</g, '&lt;')}">*</sup>`); }
export function insertNotesList(ed: Ed) {
  const notes = Array.from(ed.el.querySelectorAll<HTMLElement>('sup.fn')); if (!notes.length) { toast('Add a footnote first.', 'err'); return; }
  notes.forEach((n, i) => { n.textContent = String(i + 1); });
  insertHtml(ed, `<h3>Notes</h3><ol>${notes.map((n) => `<li>${(n.dataset.t ?? '').replace(/</g, '&lt;')}</li>`).join('')}</ol>`);
}

// ---------- comments ----------
function textNodesIn(r: Range) { const out: Text[] = []; const root = r.commonAncestorContainer; const w = document.createTreeWalker(root.nodeType === 3 ? root.parentNode! : root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (r.intersectsNode(n) && (n.textContent ?? '').length) out.push(n as Text); return out; }
export function addComment(ed: Ed, text: string): Comment | null {
  ed.restore(); const r = selRange(ed); if (!r || r.collapsed) { toast('Select the words you want to comment on.', 'err'); return null; }
  const id = uid().slice(0, 8); const quote = r.toString().slice(0, 120);
  for (const tn of textNodesIn(r)) { const s = tn === r.startContainer ? r.startOffset : 0, e = tn === r.endContainer ? r.endOffset : tn.length; if (e <= s) continue; const mid = tn.splitText(s); mid.splitText(e - s); const sp = document.createElement('span'); sp.className = 'cm'; sp.dataset.id = id; mid.replaceWith(sp); sp.append(mid); }
  const c: Comment = { id, text, by: ed.author, at: Date.now(), quote }; ed.comments.push(c); ed.changed(); return c;
}
export function removeComment(ed: Ed, id: string) { ed.el.querySelectorAll(`.cm[data-id="${id}"]`).forEach((s) => s.replaceWith(...Array.from(s.childNodes))); ed.el.normalize(); const i = ed.comments.findIndex((c) => c.id === id); if (i >= 0) ed.comments.splice(i, 1); ed.changed(); }

// ---------- suggesting (track changes) ----------
export const hasChanges = (ed: Ed) => ed.el.querySelectorAll('ins[data-by], del[data-by]').length;
export function suggestInput(ed: Ed, e: InputEvent): boolean {
  const r = selRange(ed); if (!r) return false;
  const mark = (tag: 'ins' | 'del') => { const n = document.createElement(tag); n.dataset.by = ed.author; n.dataset.t = String(Date.now()); return n; };
  if (e.inputType === 'insertText' && e.data) {
    e.preventDefault(); if (!r.collapsed) delMark(r);
    const rr = selRange(ed)!; const insEl = (rr.startContainer.parentElement?.closest('ins[data-by]') as HTMLElement | null);
    if (insEl) { document.execCommand('insertText', false, e.data); } else { const n = mark('ins'); n.textContent = e.data; rr.insertNode(n); const nr = document.createRange(); nr.setStart(n.firstChild!, n.firstChild!.textContent!.length); nr.collapse(true); getSelection()!.removeAllRanges(); getSelection()!.addRange(nr); }
    ed.changed(); return true;
  }
  if (/^delete(Content|Word)(Backward|Forward)$/.test(e.inputType)) {
    e.preventDefault();
    const sel = getSelection()!; const back = /Backward/.test(e.inputType);
    if (r.collapsed) { const ins = r.startContainer.parentElement?.closest('ins[data-by]'); if (ins && ins.textContent && back) { document.execCommand('delete'); ed.changed(); return true; } sel.modify('extend', back ? 'backward' : 'forward', e.inputType.includes('Word') ? 'word' : 'character'); }
    const rr = selRange(ed); if (rr && !rr.collapsed) { const toStart = back; delMark(rr); const s2 = getSelection()!; if (s2.rangeCount) { const q = s2.getRangeAt(0); q.collapse(toStart); } }
    ed.changed(); return true;
  }
  return false;
  function delMark(rg: Range) {
    const mine = textNodesIn(rg); const frag: HTMLElement[] = [];
    for (const tn of mine) {
      if (tn.parentElement?.closest('del[data-by]')) continue;
      const s = tn === rg.startContainer ? rg.startOffset : 0, e2 = tn === rg.endContainer ? rg.endOffset : tn.length; if (e2 <= s) continue;
      const mid = tn.splitText(s); mid.splitText(e2 - s);
      const ins = mid.parentElement?.closest('ins[data-by]') as HTMLElement | null;
      if (ins && ins.dataset.by === ed.author) { mid.remove(); continue; }
      const d = mark('del'); mid.replaceWith(d); d.append(mid); frag.push(d);
    }
    const last = frag[frag.length - 1]; const nr = document.createRange(); if (last) { nr.setStartAfter(last); nr.collapse(true); getSelection()!.removeAllRanges(); getSelection()!.addRange(nr); }
  }
}
export function resolveChanges(ed: Ed, accept: boolean, only?: Element) {
  const scope: ParentNode = only ?? ed.el;
  const list = only ? [only] : Array.from(scope.querySelectorAll('ins[data-by], del[data-by]'));
  for (const n of list) { const keep = (n.tagName === 'INS') === accept; if (keep) n.replaceWith(...Array.from(n.childNodes)); else n.remove(); }
  ed.el.normalize(); ed.changed();
}

// ---------- paste ----------
export function cleanPaste(html: string): string {
  return sanitizeHtml(html.replace(/<!--StartFragment-->|<!--EndFragment-->/g, '').replace(/<o:p>.*?<\/o:p>/gi, '')).replace(/<(p|div|span|h[1-6])[^>]*>\s*(<br>)?\s*<\/\1>/gi, (_m, t) => (t === 'p' ? '<p><br></p>' : ''));
}

// ---------- read aloud and dictation ----------
export function speakSelection(ed: Ed, lang: string, stop = false) {
  const s = window.speechSynthesis; if (!s) { toast('Your browser cannot read aloud.', 'err'); return; }
  if (stop || s.speaking) { s.cancel(); return; }
  const sel = getSelection()?.toString().trim(); const text = sel || ed.el.innerText;
  const u = new SpeechSynthesisUtterance(text.slice(0, 20000)); u.lang = lang; s.speak(u);
}
type Rec = { start(): void; stop(): void; lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] & { length: number } }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
let rec: Rec | null = null;
export const dictating = () => !!rec;
export function dictate(ed: Ed, lang: string, onState: (on: boolean) => void) {
  if (rec) { rec.stop(); return; }
  const C = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }); const R = C.SpeechRecognition ?? C.webkitSpeechRecognition;
  if (!R) { toast('Dictation needs Chrome, Edge or Safari.', 'err'); return; }
  rec = new R(); rec.lang = lang; rec.continuous = true; rec.interimResults = false;
  rec.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i]!.isFinal) { ed.restore(); document.execCommand('insertText', false, e.results[i]![0].transcript.trim() + ' '); ed.changed(); } };
  rec.onerror = (e) => { if (e.error === 'not-allowed') toast('Allow the microphone to dictate.', 'err'); else if (e.error !== 'no-speech' && e.error !== 'aborted') toast('Dictation stopped: ' + e.error, 'err'); };
  rec.onend = () => { rec = null; onState(false); };
  rec.start(); onState(true);
}

// ---------- find and replace ----------
export type FindOpts = { q: string; re: boolean; cs: boolean; word: boolean };
export function findAll(el: HTMLElement, o: FindOpts): Range[] {
  if (!o.q) return [];
  let rx: RegExp; try { rx = new RegExp(o.re ? o.q : o.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g' + (o.cs ? '' : 'i') + 'u'); if (o.word) rx = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${rx.source})(?![\\p{L}\\p{N}_])`, rx.flags); } catch { return []; }
  const nodes: Text[] = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('[contenteditable="false"]:not(.pb)') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n = w.nextNode(); n; n = w.nextNode()) nodes.push(n as Text);
  const starts: number[] = []; let text = ''; for (const n of nodes) { starts.push(text.length); text += n.data; }
  const out: Range[] = []; let m: RegExpExecArray | null; let guard = 0;
  while ((m = rx.exec(text)) && guard++ < 20000) {
    if (m[0] === '') { rx.lastIndex++; continue; }
    const s = m.index, e = s + m[0].length;
    const si = upper(starts, s), ei = upper(starts, e - 1);
    const r = document.createRange(); r.setStart(nodes[si]!, s - starts[si]!); r.setEnd(nodes[ei]!, e - starts[ei]!); out.push(r);
  }
  return out;
}
function upper(a: number[], x: number) { let lo = 0, hi = a.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (a[mid]! <= x) lo = mid; else hi = mid - 1; } return lo; }

export function spanCss(ed: Ed, css: Record<string, string>) { ed.restore(); const r = selRange(ed); if (!r || r.collapsed) { toast('Select some text first.', 'err'); return; } const sp = document.createElement('span'); Object.assign(sp.style, css); sp.appendChild(r.extractContents()); r.insertNode(sp); ed.changed(); }
export function blockCss(ed: Ed, css: Record<string, string>) { ed.restore(); for (const b of selBlocks(ed)) Object.assign(b.style, css); ed.changed(); }

// ---------- lists, sorting, captions, sources ----------
/** Turns the selection into a list with this marker, or changes the marker of the list it is in. */
export function listStyle(ed: Ed, tag: 'ul' | 'ol', marker: string) {
  ed.restore(); const cur = () => selBlocks(ed)[0]?.closest(tag) as HTMLElement | null;
  if (!cur() || cur()!.classList.contains('cl')) exec(ed, tag === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
  const l = cur(); if (!l) return; l.classList.remove('cl'); if (!l.className) l.removeAttribute('class'); l.style.listStyleType = marker; ed.changed();
}
export function sortBlocks(ed: Ed, desc: boolean) {
  ed.restore(); if (curCell(ed)) { sortTable(ed, desc); return; }
  const bl = selBlocks(ed), par = bl[0]?.parentElement; const same = bl.filter((b) => b.parentElement === par);
  if (!par || same.length < 2) { toast('Select two or more lines to sort.', 'err'); return; }
  const after = same[same.length - 1]!.nextSibling;
  same.sort((a, b) => (a.textContent ?? '').localeCompare(b.textContent ?? '', undefined, { numeric: true, sensitivity: 'base' }) * (desc ? -1 : 1)).forEach((b) => par.insertBefore(b, after)); ed.changed();
}
const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export function insertCaption(ed: Ed, kind: string, text: string) {
  const n = Array.from(ed.el.querySelectorAll('p.caption')).filter((p) => (p.textContent ?? '').startsWith(kind + ' ')).length + 1;
  insertHtml(ed, `<p class="caption" style="text-align: center"><i>${kind} ${n}. ${escAttr(text)}</i></p><p><br></p>`);
}
/** A citation keeps its source in data-t (author, title, year, publisher) so the list of sources can be rebuilt. */
export function insertCitation(ed: Ed, src: string[]) { insertInline(ed, `<span class="ct" data-t="${escAttr(src.join(' | '))}">(${escAttr([src[0], src[2]].filter(Boolean).join(', '))})</span>&nbsp;`); }
export function insertBibliography(ed: Ed) {
  const all = [...new Set(Array.from(ed.el.querySelectorAll<HTMLElement>('.ct[data-t]'), (c) => c.dataset.t!))].sort((a, b) => a.localeCompare(b));
  if (!all.length) { toast('Add a citation first.', 'err'); return; }
  const inner = '<h2>References</h2>' + all.map((s) => { const [a, t, y, p] = s.split(' | '); return `<p style="margin-left: 18pt; text-indent: -18pt">${escAttr(a || 'Unknown')}${y ? ` (${escAttr(y)})` : ''}. <i>${escAttr(t ?? '')}</i>${p ? `. ${escAttr(p)}` : ''}.</p>`; }).join('');
  const old = ed.el.querySelector('.bib'); if (old) { old.innerHTML = inner; ed.changed(); toast('List of sources updated.'); } else insertHtml(ed, `<div class="bib">${inner}</div><p><br></p>`);
}
export function cellValign(ed: Ed, v: string) { ed.restore(); const c = curCell(ed); if (!c) return; const r = selRange(ed); c.closest('table')!.querySelectorAll<HTMLElement>('td,th').forEach((x) => { if (x === c || r?.intersectsNode(x)) x.style.verticalAlign = v; }); ed.changed(); }
export function tableBorders(ed: Ed, css: string | null) { ed.restore(); const t = curCell(ed)?.closest('table'); if (!t) return; t.querySelectorAll<HTMLElement>('td,th').forEach((x) => { x.style.border = css ?? ''; }); ed.changed(); }
export function sumColumn(ed: Ed) {
  ed.restore(); const c = curCell(ed); if (!c) return; const tr = c.parentElement as HTMLTableRowElement, i = colIndex(c); let sum = 0, n = 0;
  for (const r of Array.from(c.closest('table')!.rows)) { if (r === tr) break; const x = Array.from(r.cells).find((k) => colIndex(k) === i); const v = parseFloat((x?.textContent ?? '').replace(/[,\s₹$€£%]/g, '')); if (!isNaN(v)) { sum += v; n++; } }
  if (!n) { toast('Put the cursor in the cell under the numbers you want to add up.', 'err'); return; }
  c.textContent = (Math.round(sum * 100) / 100).toLocaleString(); ed.changed();
}

// A small format-neutral document model. The editor's HTML is read into it once, and every export writer works from it.
/** Who suggested a change, and when (milliseconds). */
export type Mark = { by: string; at: number };
export type Run =
  | { t: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; sup?: boolean; sub?: boolean; color?: string; bg?: string; font?: string; size?: number; href?: string; code?: boolean; caps?: 'up' | 'small'; sp?: number; uu?: string; ins?: Mark; del?: Mark; cm?: string; fn?: string; mml?: string }
  | { br: true }
  | { img: { src: string; w: number; h: number; alt: string } };
export type Align = 'left' | 'center' | 'right' | 'justify';
export type Cell = { blocks: Block[]; bg?: string; colspan?: number; rowspan?: number; header?: boolean; w?: number };
export type Block =
  | { k: 'p'; runs: Run[]; align?: Align; style?: 'title' | 'subtitle' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'quote' | 'code'; indent?: number; rtl?: boolean; ml?: number; mr?: number; ti?: number; mt?: number; mb?: number; lh?: number; bg?: string; bd?: string }
  | { k: 'li'; runs: Run[]; level: number; ordered: boolean; checked?: boolean; align?: Align; start?: number; fmt?: string }
  | { k: 'table'; rows: Cell[][] }
  | { k: 'hr' }
  | { k: 'pb' };

const rgb = (v: string): string | undefined => {
  v = v.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(v); if (m) return m[1]!.split('').map((c) => c + c).join('');
  m = /^#([0-9a-f]{6})$/.exec(v); if (m) return m[1];
  m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?\s*\)$/.exec(v);
  if (m) { if (m[4] !== undefined && parseFloat(m[4]) === 0) return undefined; return [m[1], m[2], m[3]].map((n) => Math.min(255, +n!).toString(16).padStart(2, '0')).join(''); }
  const named: Record<string, string> = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', grey: '808080', orange: 'ffa500', purple: '800080' };
  return named[v];
};
export const hexOf = rgb;

const HEAD: Record<string, 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'> = { H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h4', H5: 'h5', H6: 'h6' };
type Fmt = Omit<Extract<Run, { t: string }>, 't'> & { marks?: boolean };

/** CSS length to points (pt, px, cm, mm, in). Anything else (em, %) is ignored. */
export function lenPt(v: string): number | undefined {
  const m = /^(-?[\d.]+)(pt|px|cm|mm|in)$/.exec(v.trim()); if (!m) return undefined;
  const n = parseFloat(m[1]!); return Math.round(n * ({ pt: 1, px: 0.75, cm: 28.3465, mm: 2.83465, in: 72 } as Record<string, number>)[m[2]!]! * 10) / 10;
}
function px2pt(v: string): number | undefined {
  const m = /^([\d.]+)(px|pt)$/.exec(v.trim()); if (!m) return undefined;
  return Math.round((m[2] === 'px' ? parseFloat(m[1]!) * 0.75 : parseFloat(m[1]!)) * 2) / 2;
}

function inlineFmt(el: HTMLElement, f: Fmt): Fmt {
  const o: Fmt = { ...f }, st = el.style, tag = el.tagName;
  if (tag === 'B' || tag === 'STRONG' || tag === 'TH') o.b = true;
  if (tag === 'I' || tag === 'EM' || tag === 'CITE') o.i = true;
  if (f.marks && el.dataset.by && (tag === 'INS' || tag === 'DEL')) { o[tag === 'INS' ? 'ins' : 'del'] = { by: el.dataset.by, at: +(el.dataset.t ?? '') || Date.now() }; return o; }
  if (f.marks && el.classList.contains('cm') && el.dataset.id) o.cm = el.dataset.id;
  if (tag === 'U' || tag === 'INS') o.u = true;
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') o.s = true;
  if (tag === 'SUP') o.sup = true;
  if (tag === 'SUB') o.sub = true;
  if (tag === 'CODE' || tag === 'KBD') o.code = true;
  if (tag === 'MARK') o.bg = 'ffff00';
  if (tag === 'A') o.href = el.getAttribute('href') || undefined;
  if (st.fontWeight && (st.fontWeight === 'bold' || +st.fontWeight >= 600)) o.b = true;
  else if (st.fontWeight === 'normal' || (st.fontWeight && +st.fontWeight < 600)) o.b = false;
  if (st.fontStyle === 'italic') o.i = true; else if (st.fontStyle === 'normal') o.i = false;
  const td = st.textDecorationLine || st.textDecoration;
  if (td) { if (td.includes('underline')) o.u = true; if (td.includes('line-through')) o.s = true; if (td === 'none') { o.u = false; o.s = false; } }
  if (st.color) o.color = rgb(st.color) ?? o.color;
  if (st.backgroundColor) o.bg = rgb(st.backgroundColor) ?? o.bg;
  if (st.fontFamily) o.font = st.fontFamily.split(',')[0]!.replace(/["']/g, '').trim();
  if (st.fontSize) o.size = px2pt(st.fontSize) ?? o.size;
  if (st.textTransform === 'uppercase') o.caps = 'up'; else if (st.fontVariant === 'small-caps' || st.fontVariantCaps === 'small-caps') o.caps = 'small';
  const ls = lenPt(st.letterSpacing); if (ls) o.sp = ls;
  if (td && o.u) { const k = st.textDecorationStyle; if (k === 'double' || k === 'dotted' || k === 'dashed' || k === 'wavy') o.uu = k; }
  if (st.verticalAlign === 'super') o.sup = true; else if (st.verticalAlign === 'sub') o.sub = true;
  return o;
}

function inlineRuns(node: Node, f: Fmt, out: Run[]) {
  for (const c of Array.from(node.childNodes)) {
    if (c.nodeType === 3) { const t = (c.textContent ?? '').replace(/\u200b/g, ''); if (t) out.push({ t, ...f }); continue; }
    if (c.nodeType !== 1) continue;
    const el = c as HTMLElement, tag = el.tagName;
    if (tag === 'BR') { out.push({ br: true }); continue; }
    if (tag === 'IMG') { const w = el.getAttribute('width') || el.style.width, h = el.getAttribute('height') || el.style.height; out.push({ img: { src: el.getAttribute('src') ?? '', w: parseFloat(w) || (el as HTMLImageElement).naturalWidth || 300, h: parseFloat(h) || (el as HTMLImageElement).naturalHeight || 200, alt: el.getAttribute('alt') ?? '' } }); continue; }
    if (f.marks && el.classList.contains('fn')) { out.push({ t: '', ...f, fn: el.dataset.t || el.title || '' }); continue; }
    if (el.classList.contains('eq')) { const mm = el.querySelector('math'); if (f.marks && mm) { out.push({ t: el.dataset.t || '', ...f, mml: mm.outerHTML }); continue; } out.push({ t: el.dataset.t || el.textContent || '', ...f, i: true }); continue; }
    if (tag === 'MATH') { out.push({ t: el.textContent ?? '', ...f, i: true }); continue; }
    if (tag === 'DEL' && el.dataset.by && !f.marks) continue; // a suggested deletion is not part of the finished text
    inlineRuns(el, inlineFmt(el, f), out);
  }
}

const isBlockTag = (n: Node) => n.nodeType === 1 && /^(P|DIV|H[1-6]|UL|OL|LI|TABLE|BLOCKQUOTE|PRE|HR|FIGURE|FIGCAPTION|DL|DT|DD)$/.test((n as Element).tagName);
const alignOf = (el: HTMLElement): Align | undefined => {
  const a = (el.style.textAlign || el.getAttribute('align') || '').toLowerCase();
  return a === 'center' || a === 'right' || a === 'justify' ? a : undefined;
};

function cellBlocks(td: HTMLElement): Block[] {
  const b: Block[] = [];
  blocksOf(td, b, 0, { b: td.tagName === 'TH' || undefined } as Fmt);
  if (!b.length) b.push({ k: 'p', runs: [] });
  return b;
}

export function blocksOf(root: Node, out: Block[], level: number, f: Fmt) {
  let run: Run[] = [];
  const flush = (style?: Extract<Block, { k: 'p' }>['style'], align?: Align, el?: HTMLElement) => {
    if (!run.length && !el) return;
    const blk: Block = { k: 'p', runs: run };
    if (style) blk.style = style;
    if (align) blk.align = align;
    if (el?.dir === 'rtl') blk.rtl = true;
    if (el) {
      const st = el.style, set = <K extends 'ml' | 'mr' | 'ti' | 'mt' | 'mb'>(k: K, v: string) => { const n = lenPt(v); if (n !== undefined && n !== 0) (blk as Record<string, unknown>)[k] = n; };
      set('ml', st.marginLeft); set('mr', st.marginRight); set('ti', st.textIndent); set('mt', st.marginTop); set('mb', st.marginBottom);
      const lh = parseFloat(st.lineHeight); if (lh > 0 && /^[\d.]+$/.test(st.lineHeight)) blk.lh = lh;
      const bg = rgb(st.backgroundColor); if (bg) blk.bg = bg;
      const bd = st.borderLeftColor || st.borderTopColor || st.borderColor; if (bd && (st.borderLeftStyle || st.borderTopStyle || st.borderStyle || st.border || st.borderLeft || st.borderTop)) blk.bd = rgb(bd) ?? '999999';
    }
    out.push(blk); run = [];
  };
  for (const c of Array.from(root.childNodes)) {
    if (!isBlockTag(c)) {
      if (c.nodeType === 3) { const t = (c.textContent ?? '').replace(/\u200b/g, ''); if (t && (run.length || t.trim())) run.push({ t, ...f }); }
      else if (c.nodeType === 1) run.push(...inlineOne(c as HTMLElement, f));
      continue;
    }
    flush();
    const el = c as HTMLElement, tag = el.tagName;
    if (tag === 'HR') out.push({ k: 'hr' });
    else if (el.classList.contains('pb')) out.push({ k: 'pb' });
    else if (tag === 'UL' || tag === 'OL') listOf(el, out, 0, tag === 'OL', f);
    else if (tag === 'TABLE') {
      const rows: Cell[][] = [];
      el.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr').forEach((tr) => {
        const cells: Cell[] = [];
        tr.querySelectorAll(':scope > td, :scope > th').forEach((td) => {
          const t = td as HTMLElement, cell: Cell = { blocks: cellBlocks(t) };
          const bg = rgb(t.style.backgroundColor); if (bg) cell.bg = bg;
          const tc = t as HTMLTableCellElement; if (tc.colSpan > 1) cell.colspan = tc.colSpan; if (tc.rowSpan > 1) cell.rowspan = tc.rowSpan;
          if (t.tagName === 'TH') cell.header = true;
          cells.push(cell);
        });
        if (cells.length) rows.push(cells);
      });
      if (rows.length) out.push({ k: 'table', rows });
    } else if (tag === 'DIV' && !el.querySelector(':scope > p, :scope > div, :scope > h1, :scope > h2, :scope > h3, :scope > ul, :scope > ol, :scope > table, :scope > blockquote, :scope > pre')) {
      inlineRuns(el, inlineFmt(el, f), run); flush(undefined, alignOf(el), el);
    } else if (tag === 'DIV' || tag === 'FIGURE') blocksOf(el, out, level, inlineFmt(el, f));
    else if (tag === 'BLOCKQUOTE') { const n = out.length; blocksOf(el, out, level, inlineFmt(el, f)); for (let i = n; i < out.length; i++) { const b = out[i]!; if (b.k === 'p' && !b.style) b.style = 'quote'; } }
    else if (tag === 'PRE') { inlineRuns(el, { ...f, code: true }, run); flush('code', undefined, el); }
    else {
      const st = HEAD[tag] ?? (el.classList.contains('title') ? 'title' : undefined);
      inlineRuns(el, inlineFmt(el, f), run);
      flush(st ?? (el.dataset.t === 'title' ? 'title' : el.dataset.t === 'subtitle' ? 'subtitle' : undefined), alignOf(el), el);
    }
  }
  flush();
}
function inlineOne(el: HTMLElement, f: Fmt): Run[] { const r: Run[] = []; const holder = el.ownerDocument.createElement('span'); holder.append(el.cloneNode(true)); inlineRuns(holder, f, r); return r; }

function listOf(list: HTMLElement, out: Block[], level: number, ordered: boolean, f: Fmt) {
  const cl = list.classList.contains('cl');
  for (const li of Array.from(list.children) as HTMLElement[]) {
    if (li.tagName !== 'LI') continue;
    const runs: Run[] = [];
    for (const c of Array.from(li.childNodes)) {
      if (c.nodeType === 1 && /^(UL|OL)$/.test((c as Element).tagName)) continue;
      if (c.nodeType === 3) { const t = c.textContent ?? ''; if (t) runs.push({ t, ...f }); }
      else if (c.nodeType === 1) { const e = c as HTMLElement; if (/^(P|DIV)$/.test(e.tagName)) { if (runs.length) runs.push({ br: true }); inlineRuns(e, inlineFmt(e, f), runs); } else runs.push(...inlineOne(e, f)); }
    }
    const b: Block = { k: 'li', runs, level, ordered, align: alignOf(li) };
    const fmt = list.style.listStyleType.replace(/["']/g, '').trim(); if (fmt) b.fmt = fmt;
    if (cl) b.checked = li.dataset.checked === '1' || li.classList.contains('done');
    out.push(b);
    li.querySelectorAll(':scope > ul, :scope > ol').forEach((n) => listOf(n as HTMLElement, out, level + 1, n.tagName === 'OL', f));
  }
}

/** `marks` keeps suggestions, comments, footnotes and equations as their own runs, for formats that can hold them (Word). */
export function htmlToModel(html: string, marks = false): Block[] {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  const out: Block[] = [];
  blocksOf(doc.body, out, 0, marks ? { marks } : {});
  return out;
}

export const plain = (runs: Run[]) => runs.map((r) => ('t' in r ? r.t : 'br' in r ? '\n' : '')).join('');

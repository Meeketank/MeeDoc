// On-screen page breaks. The document is one flowing element; a generated stylesheet opens a gap (bottom margin + space
// between sheets + top margin) wherever text would run off a page, so nothing is ever written into the document itself.
//  - Text is split between lines: a full-width ::before float whose shape is empty except for the gap pushes the lines past it.
//  - Pictures, headings and short tables move whole; long tables break between rows.
// Everything is measured once without the gaps and the shifts are worked out by arithmetic, so long documents stay quick.
// shortcut: documents in several columns are shown as one tall sheet, they only break into pages when printed.
export const GAP = 14;
type Box = [top: number, bottom: number];
type Mark = { e: Element; want: number; key: string; end?: boolean };

/** Lays the pages out and returns how many there are. Lengths are unzoomed CSS pixels. */
export function layoutPages(paper: HTMLElement, body: HTMLElement, style: HTMLStyleElement, ph: number, split: boolean): number {
  style.textContent = ''; if (!split) return 1;
  const cs = getComputedStyle(paper), mt = parseFloat(cs.paddingTop), mb = parseFloat(cs.paddingBottom), room = ph - mt - mb, pitch = ph + GAP, gap = mb + GAP + mt;
  let pr = paper.getBoundingClientRect(); const z = pr.width / paper.offsetWidth || 1;
  const real = (r: DOMRect): Box => [(r.top - pr.top) / z, (r.bottom - pr.top) / z];
  const cache = new Map<Element, Box>(), lineCache = new Map<Element, number[]>(), fix = new Map<string, number>();
  const raw = (e: Element) => { let b = cache.get(e); if (!b) cache.set(e, (b = real(e.getBoundingClientRect()))); return b; };
  const css = new Map<Element, { st: CSSStyleDeclaration; lh: number; pad: number; skip: boolean }>();
  const info = (e: Element) => { let c = css.get(e); if (!c) { const st = getComputedStyle(e); css.set(e, (c = { st, lh: parseFloat(st.lineHeight) || 20, pad: (parseFloat(st.paddingTop) || 0) + (parseFloat(st.borderTopWidth) || 0), skip: st.display === 'none' || st.position === 'absolute' })); } return c; };
  /** Where each line of a block begins, measured without gaps. */
  const linesOf = (e: Element): number[] => {
    let l = lineCache.get(e); if (l) return l;
    const { lh, pad } = info(e), [t, b] = raw(e), h = b - t - pad * 2, n = Math.round(h / lh), t0 = t + pad;
    if (n > 0 && Math.abs(h / lh - n) < .03) l = Array.from({ length: n }, (_, i) => t0 + (i * h) / n);
    else { // mixed sizes: group the text boxes into lines and put the borders half way
      const g = document.createRange(); g.selectNodeContents(e); const rs = Array.from(g.getClientRects(), real).filter((r) => r[1] > r[0]).sort((a, c) => a[0] + a[1] - c[0] - c[1]); l = [t0]; let end = -1;
      for (const [a, c] of rs) { if (end >= 0 && (a + c) / 2 > end) { l.push((a + end) / 2); end = c; } else end = Math.max(end, c); }
    }
    lineCache.set(e, l); return l;
  };
  const start = (p: number) => p * pitch + mt, end = (p: number) => p * pitch + ph - mb, at = (y: number) => Math.max(0, Math.floor(y / pitch));

  let rules: string[] = [], marks: Mark[] = [], shift = 0, prev = mt; // prev: raw bottom of whatever is above
  type Spot = { e: HTMLElement; sel: string; prev: number };
  const push = (s: Spot, y: number) => { const d = y - raw(s.e)[0] - shift; if (d < .5) return; rules.push(`${s.sel}{margin-top:${raw(s.e)[0] - s.prev + d + (fix.get(s.sel) ?? 0)}px !important}`); shift += d; marks.push({ e: s.e, want: y, key: s.sel }); };
  const walk = (kids: HTMLElement[], pre: string) => {
    let brk = false, heads: Spot | null = null; // heads: first of the headings directly above, which must stay with what follows
    for (let i = 0; i < kids.length; i++) {
      const e = kids[i]!, c = info(e); if (c.skip) continue;
      if (e.classList.contains('pb')) { brk = true; heads = null; prev = raw(e)[1]; continue; }
      const sel = `${pre}>:nth-child(${i + 1})`, me: Spot = { e, sel, prev }, [t, b] = raw(e), h = b - t; let p = at(t + shift);
      const next = () => { const k = heads && raw(heads.e)[0] + shift > start(at(raw(heads.e)[0] + shift)) + 2 ? heads : me; push(k, start(p + 1)); p = at(t + shift); };
      if (brk && t + shift > start(p) + 1) { push(me, start(p + 1)); p = at(t + shift); } else if (t + shift > end(p) - 4) next();
      brk = false;
      if (b + shift > end(p) + 1) {
        const kid = Array.from(e.children) as HTMLElement[];
        if (e.tagName === 'TABLE') {
          const trs = Array.from((e as HTMLTableElement).rows); if (h <= room || (trs[0] && raw(trs[0])[1] + shift > end(p))) next();
          if (b + shift > end(p) + 1) for (const tr of trs) {
            const [a, z1] = raw(tr), q = at(a + shift); if (z1 + shift <= end(q) + 1 || z1 - a > room || a + shift <= start(q) + 1) continue;
            const d = start(q + 1) - a - shift, tb = tr.parentElement!, pad = tr.cells[0] ? parseFloat(getComputedStyle(tr.cells[0]).paddingTop) || 0 : 0;
            rules.push(`${sel}>:nth-child(${Array.from(e.children).indexOf(tb) + 1})>:nth-child(${Array.from(tb.children).indexOf(tr) + 1})>*{padding-top:${pad + d}px !important}`); shift += d;
          }
        } else if (/^(UL|OL|BLOCKQUOTE|DIV)$/.test(e.tagName) && kid.length && kid.every((k) => /^(LI|P|DIV|H\d|UL|OL|TABLE|BLOCKQUOTE|PRE)$/.test(k.tagName))) { if (c.pad) prev = t + c.pad; walk(kid, sel); }
        else {
          const fixed = /^(H\d|HR|IMG|FIGURE)$/.test(e.tagName) || e.matches('.cl>li,.dc') || !!e.querySelector('img,table,ul,ol,[style*="float"]') || h < c.lh * 2.2;
          if (h <= room && (fixed || end(p) - t - shift < c.lh * 2)) next(); // at least two lines stay on each side
          if (b + shift > end(p) + 1 && !fixed) {
            const y0 = t + shift + c.pad, pts = ['0 0']; let last = 0;
            for (const top of linesOf(e).map((y, k, all) => [y, all[k + 1] ?? b - c.pad] as const)) {
              const q = at(top[0] + shift + 1); if (top[1] + shift <= end(q) + .5 || top[0] + shift <= start(q) + .5) continue;
              const a = end(q) - y0; pts.push(`0 ${a}px`, `100% ${a}px`, `100% ${a + gap}px`, `0 ${a + gap}px`); last = a + gap; shift += start(q + 1) - top[0] - shift;
            }
            if (last) { rules.push(`${sel}::before{content:"";float:left;width:100%;height:${last}px;margin:0;shape-outside:polygon(${pts.join(',')});pointer-events:none}`); shift += fix.get(sel + '~') ?? 0; marks.push({ e, end: true, want: b + shift, key: sel + '~' }); }
          }
        }
      }
      prev = b; if (!/^H[1-6]$/.test(e.tagName)) heads = null; else heads ??= me;
    }
  };
  let pages = 1; const kids = Array.from(body.children) as HTMLElement[];
  for (let round = 0; round < 3; round++) {
    style.textContent = ''; rules = []; marks = []; shift = 0; prev = mt; walk(kids, '.sheet');
    const lastEl = kids.filter((k) => !info(k).skip).pop(); pages = lastEl ? at(raw(lastEl)[1] + shift - 1) + 1 : 1;
    style.textContent = rules.length ? `@media screen{${rules.join('')}}` : '';
    if (!marks.length) break;
    // compare with what the browser really did; feed any difference back in and lay out again
    pr = paper.getBoundingClientRect(); let off = 0, found = false;
    for (const m of marks) { const d = real(m.e.getBoundingClientRect())[m.end ? 1 : 0] - m.want - off; if (Math.abs(d) > 3) { fix.set(m.key, (fix.get(m.key) ?? 0) + (m.end ? d : -d)); found = true; off += d; } }
    if (!found) break;
  }
  return pages;
}

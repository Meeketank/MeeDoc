import JSZip from 'jszip';
import { DEFAULT_PAGE, SIZES, type PageSetup } from './page';
import { fontStack } from './fonts';
import { LIST_FMT } from './docx';
import { mathToTex, ommlToMath } from './omml';
import type { Comment } from '../store';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kids = (e: Element, n: string) => Array.from(e.children).filter((c) => c.localName === n);
const kid = (e: Element | null | undefined, n: string) => (e ? kids(e, n)[0] : undefined);
const attr = (e: Element | null | undefined, n: string) => e?.getAttributeNS(W, n) ?? e?.getAttribute('w:' + n) ?? null;
const on = (e: Element | undefined) => !!e && !['0', 'false', 'off', 'none'].includes((attr(e, 'val') ?? 'true').toLowerCase());
const parse = (s: string) => new DOMParser().parseFromString(s, 'application/xml');

type RProps = { b?: boolean; i?: boolean; u?: boolean; s?: boolean; sup?: boolean; sub?: boolean; color?: string; bg?: string; font?: string; size?: number; caps?: boolean };
type Style = { name: string; basedOn?: string; r: RProps; jc?: string; ind?: number; np?: Element };
const HEADING = /^(heading|titre|überschrift)\s*(\d)$/i;

function readR(rpr: Element | undefined): RProps {
  const o: RProps = {};
  if (!rpr) return o;
  const b = kid(rpr, 'b'); if (b) o.b = on(b);
  const i = kid(rpr, 'i'); if (i) o.i = on(i);
  const u = kid(rpr, 'u'); if (u) o.u = (attr(u, 'val') ?? 'single') !== 'none';
  const s = kid(rpr, 'strike') ?? kid(rpr, 'dstrike'); if (s) o.s = on(s);
  const va = attr(kid(rpr, 'vertAlign'), 'val'); if (va === 'superscript') o.sup = true; else if (va === 'subscript') o.sub = true;
  const c = attr(kid(rpr, 'color'), 'val'); if (c && /^[0-9a-f]{6}$/i.test(c)) o.color = c.toLowerCase();
  const hl = attr(kid(rpr, 'highlight'), 'val'); if (hl && hl !== 'none') o.bg = ({ yellow: 'ffff00', green: '00ff00', cyan: '00ffff', magenta: 'ff00ff', blue: '0000ff', red: 'ff0000', lightGray: 'd3d3d3' } as Record<string, string>)[hl] ?? 'ffff00';
  const shd = attr(kid(rpr, 'shd'), 'fill'); if (shd && /^[0-9a-f]{6}$/i.test(shd)) o.bg = shd.toLowerCase();
  const sz = attr(kid(rpr, 'sz'), 'val'); if (sz && +sz > 0) o.size = +sz / 2;
  const rf = kid(rpr, 'rFonts'); const f = attr(rf, 'ascii') ?? attr(rf, 'hAnsi') ?? attr(rf, 'cs'); if (f) o.font = f;
  const caps = kid(rpr, 'caps'); if (caps) o.caps = on(caps);
  return o;
}

export type ImportResult = { html: string; page: PageSetup; title: string; comments: Comment[] };

export async function docxToHtml(data: ArrayBuffer | Blob): Promise<ImportResult> {
  const zip = await JSZip.loadAsync(data);
  const text = async (p: string) => zip.file(p)?.async('string') ?? null;
  const main = await text('word/document.xml');
  if (!main) throw new Error('This is not a Word document (.docx).');
  const doc = parse(main);
  const rels = new Map<string, { target: string; ext: boolean }>();
  const relsXml = await text('word/_rels/document.xml.rels');
  if (relsXml) for (const r of Array.from(parse(relsXml).getElementsByTagName('Relationship'))) rels.set(r.getAttribute('Id')!, { target: r.getAttribute('Target') ?? '', ext: r.getAttribute('TargetMode') === 'External' });

  // styles
  const styles = new Map<string, Style>();
  let defR: RProps = {}, defSize = 11, defFont = 'Calibri';
  const stXml = await text('word/styles.xml');
  if (stXml) {
    const sx = parse(stXml);
    const dr = sx.getElementsByTagNameNS(W, 'rPrDefault')[0];
    if (dr) { defR = readR(kid(dr, 'rPr')); if (defR.size) defSize = defR.size; if (defR.font) defFont = defR.font; }
    for (const s of Array.from(sx.getElementsByTagNameNS(W, 'style'))) {
      const id = attr(s, 'styleId'); if (!id) continue;
      const ppr = kid(s, 'pPr');
      styles.set(id, { name: attr(kid(s, 'name'), 'val') ?? id, basedOn: attr(kid(s, 'basedOn'), 'val') ?? undefined, r: readR(kid(s, 'rPr')), jc: attr(kid(ppr, 'jc'), 'val') ?? undefined, np: kid(ppr, 'numPr') });
    }
  }
  const chain = (id: string | null | undefined): Style[] => { const out: Style[] = []; let cur = id ? styles.get(id) : undefined, n = 0; while (cur && n++ < 8) { out.unshift(cur); cur = cur.basedOn ? styles.get(cur.basedOn) : undefined; } return out; };
  const styleR = (id: string | null | undefined): RProps => Object.assign({}, ...chain(id).map((s) => s.r));
  const styleKind = (id: string | null | undefined): string | undefined => {
    for (const s of chain(id).reverse()) { const m = HEADING.exec(s.name); if (m) return 'h' + Math.min(6, +m[2]!); if (/^title$/i.test(s.name)) return 'title'; if (/^subtitle$/i.test(s.name)) return 'subtitle'; if (/^(quote|intense quote)$/i.test(s.name)) return 'quote'; }
    return undefined;
  };

  // markers the browser would not use by itself; the usual 1. and bullet stay unset
  const markerCss = (fmt: string, txt: string): string | undefined => { const k = fmt === 'bullet' ? txt : fmt; const css = Object.entries(LIST_FMT).find(([, v]) => v === k)?.[0]; if (css) return css === 'decimal' || css === 'disc' ? undefined : css; return fmt === 'bullet' && /^[\u2013\u2190-\u21ff\u2600-\u27bf]$/.test(txt) ? `'${txt} '` : undefined; };
  // numbering: numId -> per-level kind
  const nums = new Map<string, Map<number, { ordered: boolean; start: number; fmt?: string }>>();
  const nXml = await text('word/numbering.xml');
  if (nXml) {
    const nx = parse(nXml);
    const abs = new Map<string, Map<number, { ordered: boolean; start: number; fmt?: string }>>();
    for (const a of Array.from(nx.getElementsByTagNameNS(W, 'abstractNum'))) {
      const lv = new Map<number, { ordered: boolean; start: number; fmt?: string }>();
      for (const l of kids(a, 'lvl')) lv.set(+(attr(l, 'ilvl') ?? 0), { ordered: !['bullet', 'none'].includes(attr(kid(l, 'numFmt'), 'val') ?? 'decimal'), start: +(attr(kid(l, 'start'), 'val') ?? 1), fmt: markerCss(attr(kid(l, 'numFmt'), 'val') ?? 'decimal', attr(kid(l, 'lvlText'), 'val') ?? '') });
      abs.set(attr(a, 'abstractNumId')!, lv);
    }
    for (const n of Array.from(nx.getElementsByTagNameNS(W, 'num'))) { const a = abs.get(attr(kid(n, 'abstractNumId'), 'val') ?? ''); if (a) nums.set(attr(n, 'numId')!, a); }
  }

  const images = new Map<string, string>();
  const imgSrc = async (rid: string) => {
    if (images.has(rid)) return images.get(rid)!;
    const r = rels.get(rid); if (!r || r.ext) return '';
    const path = 'word/' + r.target.replace(/^\/?(word\/)?/, '');
    const f = zip.file(path); if (!f) return '';
    const ext = (path.split('.').pop() ?? '').toLowerCase();
    const mime = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' } as Record<string, string>)[ext];
    if (!mime) return '';
    const s = `data:${mime};base64,${await f.async('base64')}`; images.set(rid, s); return s;
  };

  const runCss = (p: RProps) => {
    const css: string[] = [];
    if (p.font && p.font !== defFont) css.push(`font-family: ${fontStack(p.font)}`);
    if (p.size && p.size !== defSize) css.push(`font-size: ${p.size}pt`);
    if (p.color && p.color !== '000000') css.push(`color: #${p.color}`);
    if (p.bg) css.push(`background-color: #${p.bg}`);
    if (p.caps) css.push('text-transform: uppercase');
    return css.join('; ');
  };

  // footnotes, endnotes and comments live in their own files
  const partText = async (file: string, tag: string) => { const x = await text(`word/${file}.xml`), out = new Map<string, Element>(); if (x) for (const e of Array.from(parse(x).getElementsByTagNameNS(W, tag))) out.set(attr(e, 'id') ?? '', e); return out; };
  const words = (e: Element) => kids(e, 'p').map((p) => Array.from(p.getElementsByTagNameNS(W, 't')).map((t) => t.textContent).join('')).join('\n').trim();
  const foot = await partText('footnotes', 'footnote'), endn = await partText('endnotes', 'endnote');
  const comments: Comment[] = [], cmIds = new Map<string, string>(), cmNow = new Set<string>();
  for (const [id, e] of await partText('comments', 'comment')) { const own = `w${id}`; cmIds.set(id, own); comments.push({ id: own, text: words(e), by: attr(e, 'author') || 'Unknown', at: Date.parse(attr(e, 'date') ?? '') || Date.now() }); }

  async function runHtml(r: Element, inherit: RProps): Promise<string> {
    const p: RProps = { ...inherit, ...styleR(attr(kid(kid(r, 'rPr'), 'rStyle'), 'val')), ...readR(kid(r, 'rPr')) };
    let inner = '';
    for (const c of Array.from(r.children)) {
      const n = c.localName;
      if (n === 't' || n === 'delText') inner += esc(c.textContent ?? '');
      else if (n === 'tab') inner += '&emsp;';
      else if (n === 'br' || n === 'cr') inner += attr(c, 'type') === 'page' ? '\u0000PB\u0000' : '<br>';
      else if (n === 'footnoteReference' || n === 'endnoteReference') { const e = (n[0] === 'f' ? foot : endn).get(attr(c, 'id') ?? ''); return e ? `<sup class="fn" data-t="${esc(words(e))}" title="${esc(words(e))}">*</sup>` : ''; }
      else if (n === 'noBreakHyphen') inner += '\u2011';
      else if (n === 'sym') { const ch = attr(c, 'char'); if (ch) inner += String.fromCodePoint(parseInt(ch, 16) & 0xffff); }
      else if (n === 'drawing' || n === 'pict') {
        for (const bl of Array.from(c.getElementsByTagName('*')).filter((e) => e.localName === 'blip')) {
          const rid = bl.getAttribute('r:embed') ?? bl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
          const src = rid ? await imgSrc(rid) : '';
          const ext = Array.from(c.getElementsByTagName('*')).find((e) => e.localName === 'extent');
          const cx = ext ? Math.round(+(ext.getAttribute('cx') ?? 0) / 9525) : 0, cy = ext ? Math.round(+(ext.getAttribute('cy') ?? 0) / 9525) : 0;
          const dp = Array.from(c.getElementsByTagName('*')).find((e) => e.localName === 'docPr');
          if (src) inner += `<img src="${src}" alt="${esc(dp?.getAttribute('descr') ?? '')}"${cx ? ` width="${cx}" height="${cy}"` : ''}>`;
          break;
        }
      }
    }
    if (!inner) return '';
    if (inner.includes('\u0000PB\u0000')) return inner.split('\u0000PB\u0000').map((s) => (s ? wrapRun(s, p) : '')).join('\u0000PB\u0000');
    return wrapRun(inner, p);
  }
  function wrapRun(inner: string, p: RProps) {
    let h = inner;
    if (p.b) h = `<b>${h}</b>`; if (p.i) h = `<i>${h}</i>`; if (p.u) h = `<u>${h}</u>`; if (p.s) h = `<s>${h}</s>`;
    if (p.sup) h = `<sup>${h}</sup>`; else if (p.sub) h = `<sub>${h}</sub>`;
    const css = runCss(p);
    return css ? `<span style="${css}">${h}</span>` : h;
  }
  async function inlineHtml(par: Element, inherit: RProps): Promise<string> {
    let out = '';
    for (const c of Array.from(par.children)) {
      const n = c.localName;
      if (n === 'r') { const x = await runHtml(c, inherit); out += x && cmNow.size && !x.includes('\u0000PB') ? [...cmNow].reduce((t, id) => `<span class="cm" data-id="${id}">${t}</span>`, x) : x; }
      else if (n === 'commentRangeStart') { const id = cmIds.get(attr(c, 'id') ?? ''); if (id) { cmNow.add(id); const cm = comments.find((k) => k.id === id)!; cm.quote ??= ''; } }
      else if (n === 'commentRangeEnd') cmNow.delete(cmIds.get(attr(c, 'id') ?? '') ?? '');
      else if (n === 'oMath' || n === 'oMathPara') for (const m of n === 'oMath' ? [c] : Array.from(c.children).filter((x) => x.localName === 'oMath')) { const mm = ommlToMath(m); out += `<span class="eq" contenteditable="false" data-t="${esc(mathToTex(parse(mm).documentElement))}">${mm}</span>`; }
      else if (n === 'del' || n === 'ins') { const x = await inlineHtml(c, inherit); if (x) out += `<${n} data-by="${esc(attr(c, 'author') || 'Unknown')}" data-t="${Date.parse(attr(c, 'date') ?? '') || Date.now()}">${x}</${n}>`; }
      else if (n === 'hyperlink') {
        const rid = c.getAttribute('r:id'); const href = rid ? rels.get(rid)?.target : (attr(c, 'anchor') ? '#' + attr(c, 'anchor') : '');
        let inner = ''; for (const r of kids(c, 'r')) inner += await runHtml(r, inherit);
        out += href && /^(https?:|mailto:|tel:|#)/i.test(href) ? `<a href="${esc(href)}">${inner}</a>` : inner;
      } else if (n === 'smartTag' || n === 'sdt' || n === 'sdtContent' || n === 'fldSimple') out += await inlineHtml(c, inherit);
    }
    return out;
  }

  const pageBreakFix = (h: string) => h.replace(/\u0000PB\u0000/g, '</p><div class="pb"></div><p>');

  async function paragraph(par: Element): Promise<{ html: string; list?: { id: string; lvl: number }; kind?: string }> {
    const ppr = kid(par, 'pPr');
    const sid = attr(kid(ppr, 'pStyle'), 'val');
    const kind = styleKind(sid);
    const base: RProps = { ...styleR(sid) };
    if (kind && /^h|title|subtitle/.test(kind)) { delete base.size; delete base.color; delete base.font; delete base.b; }
    if (kind === 'quote') { delete base.i; delete base.color; }
    const jc = attr(kid(ppr, 'jc'), 'val') ?? chain(sid).map((s) => s.jc).filter(Boolean).pop();
    const align = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' || jc === 'distribute' ? 'justify' : '';
    const ind = +(attr(kid(ppr, 'ind'), 'left') ?? attr(kid(ppr, 'ind'), 'start') ?? 0);
    const rtl = !!kid(ppr, 'bidi');
    const inner = pageBreakFix(await inlineHtml(par, base));
    const css = [align && `text-align: ${align}`, ind > 0 && !kid(ppr, 'numPr') ? `margin-left: ${Math.round(ind / 20)}pt` : ''].filter(Boolean).join('; ');
    const tag = kind && /^h[1-6]$/.test(kind) ? kind : 'p';
    const open = `<${tag}${css ? ` style="${css}"` : ''}${rtl ? ' dir="rtl"' : ''}${kind === 'title' || kind === 'subtitle' ? ` data-t="${kind}"` : ''}>`;
    const np = kid(ppr, 'numPr') ?? chain(sid).map((s) => s.np).filter(Boolean).pop();
    let html = `${open}${inner || (tag === 'p' ? '<br>' : '')}</${tag}>`;
    html = html.replace(/<p[^>]*><\/p>/g, '').replace(/<p( [^>]*)?><br><\/p>/g, (m) => m);
    if (kind === 'quote') html = `<blockquote>${html}</blockquote>`;
    if (np) { const id = attr(kid(np, 'numId'), 'val'); if (id && id !== '0') return { html: inner || '<br>', list: { id, lvl: +(attr(kid(np, 'ilvl'), 'val') ?? 0) }, kind } ; }
    return { html, kind };
  }

  async function table(tbl: Element): Promise<string> {
    const rows = kids(tbl, 'tr');
    const grid: { span: number; restart: boolean; cont: boolean; el: Element }[][] = rows.map((tr) => kids(tr, 'tc').map((tc) => { const pr = kid(tc, 'tcPr'); const vm = kid(pr, 'vMerge'); return { span: +(attr(kid(pr, 'gridSpan'), 'val') ?? 1), restart: !!vm && attr(vm, 'val') === 'restart', cont: !!vm && attr(vm, 'val') !== 'restart', el: tc }; }));
    // rowspan for each restart cell = how many following rows continue it at the same grid column
    const colStart = grid.map((r) => { let c = 0; return r.map((x) => { const s = c; c += x.span; return s; }); });
    let html = '<table><tbody>';
    for (let ri = 0; ri < rows.length; ri++) {
      html += '<tr>';
      for (let ci = 0; ci < grid[ri]!.length; ci++) {
        const g = grid[ri]![ci]!; if (g.cont) continue;
        let rs = 1;
        if (g.restart) for (let k = ri + 1; k < rows.length; k++) { const idx = colStart[k]!.indexOf(colStart[ri]![ci]!); if (idx >= 0 && grid[k]![idx]!.cont) rs++; else break; }
        const fill = attr(kid(kid(g.el, 'tcPr'), 'shd'), 'fill');
        const cellHtml = await body(g.el);
        html += `<td${g.span > 1 ? ` colspan="${g.span}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''}${fill && /^[0-9a-f]{6}$/i.test(fill) ? ` style="background-color: #${fill}"` : ''}>${cellHtml || '<p><br></p>'}</td>`;
      }
      html += '</tr>';
    }
    return html + '</tbody></table><p><br></p>';
  }

  async function body(root: Element): Promise<string> {
    let out = '';
    const stack: { tag: 'ul' | 'ol'; lvl: number; id: string }[] = [];
    const closeTo = (lvl: number) => { while (stack.length && stack[stack.length - 1]!.lvl > lvl) { out += `</li></${stack.pop()!.tag}>`; } };
    const closeAll = () => { closeTo(-1); };
    const items: Element[] = [];
    const collect = (e: Element) => { for (const c of Array.from(e.children)) { if (['p', 'tbl'].includes(c.localName)) items.push(c); else if (['sdt', 'sdtContent', 'ins', 'customXml'].includes(c.localName)) collect(c); } };
    collect(root);
    for (const el of items) {
      if (el.localName === 'tbl') { closeAll(); out += await table(el); continue; }
      const p = await paragraph(el);
      if (!p.list) { closeAll(); out += p.html; continue; }
      const def = nums.get(p.list.id)?.get(p.list.lvl) ?? { ordered: false, start: 1, fmt: undefined };
      const tag = def.ordered ? 'ol' : 'ul';
      closeTo(p.list.lvl);
      const top = stack[stack.length - 1];
      if (top && top.lvl === p.list.lvl && (top.tag !== tag || top.id !== p.list.id)) { out += `</li></${top.tag}>`; stack.pop(); }
      const cur = stack[stack.length - 1];
      if (cur && cur.lvl === p.list.lvl) out += '</li>';
      else { stack.push({ tag, lvl: p.list.lvl, id: p.list.id }); out += `<${tag}${def.ordered && def.start !== 1 ? ` start="${def.start}"` : ''}${def.fmt ? ` style="list-style-type: ${def.fmt}"` : ''}>`; }
      out += `<li>${p.html}`;
    }
    closeAll();
    return out;
  }

  const bodyEl = doc.getElementsByTagNameNS(W, 'body')[0]!;
  let html = await body(bodyEl);

  // page setup
  const page: PageSetup = { ...DEFAULT_PAGE, margin: { ...DEFAULT_PAGE.margin }, font: defFont, fontSize: defSize };
  const sect = Array.from(bodyEl.children).filter((c) => c.localName === 'sectPr').pop() ?? doc.getElementsByTagNameNS(W, 'sectPr')[0];
  if (sect) {
    const pg = kid(sect, 'pgSz'), pm = kid(sect, 'pgMar');
    if (pg) {
      let w = +(attr(pg, 'w') ?? 0) / 566.93, h = +(attr(pg, 'h') ?? 0) / 566.93;
      const land = attr(pg, 'orient') === 'landscape' || w > h; if (land) [w, h] = [h, w];
      const hit = (Object.entries(SIZES) as [PageSetup['size'], [number, number]][]).find(([, [sw, sh]]) => Math.abs(sw - w) < 0.4 && Math.abs(sh - h) < 0.4);
      if (hit) { page.size = hit[0]; page.landscape = land; }
    }
    if (pm) { const g = (n: string, d: number) => { const v = attr(pm, n); return v ? +(+v / 566.93).toFixed(2) : d; }; page.margin = { t: g('top', 2.54), r: g('right', 2.54), b: g('bottom', 2.54), l: g('left', 2.54) }; }
    const cols = attr(kid(sect, 'cols'), 'num'); if (cols && +cols > 1) page.cols = Math.min(4, +cols);
    const grabHF = async (kind: 'header' | 'footer') => {
      const ref = kid(sect, kind + 'Reference'); const rid = ref?.getAttribute('r:id'); const t = rid ? rels.get(rid)?.target : null; if (!t) return '';
      const x = await text('word/' + t); if (!x) return '';
      return Array.from(parse(x).getElementsByTagNameNS(W, 't')).map((e) => e.textContent).join('').trim();
    };
    if (kid(sect, 'titlePg')) page.firstPlain = true;
    page.header = await grabHF('header'); page.footer = await grabHF('footer');
    if (/page/i.test(page.footer)) { page.pageNumbers = true; page.footer = page.footer.replace(/\s*Page\s*\d*\s*$/i, '').trim(); }
  }
  html = html.replace(/\u0000PB\u0000/g, '<div class="pb"></div>');
  const core = await text('docProps/core.xml');
  const title = core ? (/<dc:title>([^<]*)<\/dc:title>/.exec(core)?.[1] ?? '') : '';
  if (comments.length) { const d = new DOMParser().parseFromString(html, 'text/html'); for (const c of comments) c.quote = Array.from(d.querySelectorAll(`.cm[data-id="${c.id}"]`)).map((x) => x.textContent).join('').slice(0, 120); }
  return { html, page, title, comments };
}

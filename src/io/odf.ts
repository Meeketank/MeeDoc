// OpenDocument text (.odt) writer and reader, plus EPUB and standalone HTML.
import JSZip from 'jszip';
import type { Block, Run } from './model';
import { DEFAULT_PAGE, fillTokens, pageDims, type PageSetup } from './page';
import { basicImages, type ImageResolver } from './docx';
import { fontStack } from './fonts';

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/"';

export async function modelToOdt(blocks: Block[], page: PageSetup = DEFAULT_PAGE, title = 'Document', resolve: ImageResolver = basicImages): Promise<Blob> {
  const spans = new Map<string, string>(), pstyles = new Map<string, string>();
  const media: { name: string; bytes: Uint8Array; mime: string }[] = [];
  const sp = (r: Extract<Run, { t: string }>) => {
    const a: string[] = [];
    if (r.b) a.push('fo:font-weight="bold"'); if (r.i) a.push('fo:font-style="italic"'); if (r.u) a.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
    if (r.s) a.push('style:text-line-through-style="solid"'); if (r.color) a.push(`fo:color="#${r.color}"`); if (r.bg) a.push(`fo:background-color="#${r.bg}"`);
    if (r.size) a.push(`fo:font-size="${r.size}pt"`); if (r.font) a.push(`style:font-name="${esc(r.font)}" fo:font-family="${esc(r.font)}"`); if (r.code) a.push('style:font-name="Consolas" fo:font-family="Consolas"');
    if (r.sup) a.push('style:text-position="super 58%"'); else if (r.sub) a.push('style:text-position="sub 58%"');
    if (!a.length) return '';
    const key = a.join(' '); if (!spans.has(key)) spans.set(key, `T${spans.size + 1}`);
    return spans.get(key)!;
  };
  const ps = (b: { align?: string; style?: string; indent?: number; rtl?: boolean; ml?: number; mr?: number; ti?: number; mt?: number; mb?: number; lh?: number; bg?: string; bd?: string }) => {
    const base = b.style ? { title: 'Title', subtitle: 'Subtitle', h1: 'Heading_20_1', h2: 'Heading_20_2', h3: 'Heading_20_3', h4: 'Heading_20_4', h5: 'Heading_20_5', h6: 'Heading_20_6', quote: 'Quotations', code: 'Preformatted_20_Text' }[b.style] : undefined;
    const x = b as { ml?: number; mr?: number; ti?: number; mt?: number; mb?: number; lh?: number; bg?: string; bd?: string };
    if (!b.align && !b.indent && !b.rtl && !x.ml && !x.mr && !x.ti && x.mt === undefined && x.mb === undefined && !x.lh && !x.bg && !x.bd) return base ?? 'Standard';
    const cm = (pt: number) => `${(pt / 28.3465).toFixed(2)}cm`;
    const props = [b.align ? `fo:text-align="${b.align === 'justify' ? 'justify' : b.align}"` : '', x.ml || b.indent ? `fo:margin-left="${x.ml ? cm(x.ml) : b.indent! * 1.27 + 'cm'}"` : '', x.mr ? `fo:margin-right="${cm(x.mr)}"` : '', x.ti ? `fo:text-indent="${cm(x.ti)}"` : '', x.mt !== undefined ? `fo:margin-top="${cm(x.mt)}"` : '', x.mb !== undefined ? `fo:margin-bottom="${cm(x.mb)}"` : '', x.lh ? `fo:line-height="${Math.round(x.lh * 100)}%"` : '', x.bg ? `fo:background-color="#${x.bg}"` : '', x.bd ? `fo:border="0.75pt solid #${x.bd}"` : '', b.rtl ? 'style:writing-mode="rl-tb"' : ''].filter(Boolean).join(' ');
    const key = `${base ?? 'Standard'}|${props}`; if (!pstyles.has(key)) pstyles.set(key, `P${pstyles.size + 1}`);
    return pstyles.get(key)!;
  };
  const runs = async (rs: Run[]) => {
    let o = '';
    for (const r of rs) {
      if ('br' in r) { o += '<text:line-break/>'; continue; }
      if ('img' in r) {
        const im = await resolve(r.img.src); if (!im) continue;
        const name = `Pictures/img${media.length + 1}.${im.ext === 'jpeg' ? 'jpg' : im.ext}`; media.push({ name, bytes: im.bytes, mime: `image/${im.ext}` });
        o += `<draw:frame draw:name="img${media.length}" text:anchor-type="as-char" svg:width="${(r.img.w * 0.02646).toFixed(2)}cm" svg:height="${(r.img.h * 0.02646).toFixed(2)}cm"><draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`; continue;
      }
      let t = esc(r.t).replace(/\t/g, '<text:tab/>').replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`);
      const s = sp(r); if (s) t = `<text:span text:style-name="${s}">${t}</text:span>`;
      if (r.href) t = `<text:a xlink:type="simple" xlink:href="${esc(r.href)}">${t}</text:a>`;
      o += t;
    }
    return o;
  };
  let body = '';
  const blockOut = async (bl: Block[]): Promise<string> => {
    let out = '';
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i]!;
      if (b.k === 'li') {
        const top0 = (b as Extract<Block, { k: 'li' }>).ordered; let j = i + 1; while (j < bl.length && bl[j]!.k === 'li' && !((bl[j] as Extract<Block, { k: 'li' }>).level === 0 && (bl[j] as Extract<Block, { k: 'li' }>).ordered !== top0)) j++;
        const group = bl.slice(i, j) as Extract<Block, { k: 'li' }>[]; i = j - 1;
        const open: boolean[] = []; let l = '';
        for (const it of group) {
          const style = it.checked !== undefined ? 'LCheck' : it.ordered ? 'LNum' : 'LBul';
          while (open.length > it.level + 1) { open.pop(); l += '</text:list-item></text:list>'; }
          if (open.length === it.level + 1) l += '</text:list-item><text:list-item>';
          else { while (open.length < it.level + 1) { open.push(true); l += `<text:list${open.length === 1 ? ` text:style-name="${style}"` : ''}><text:list-item>`; if (open.length < it.level + 1) l += ''; } }
          l += `<text:p text:style-name="${ps({ align: it.align })}">${it.checked !== undefined ? (it.checked ? '\u2611 ' : '\u2610 ') : ''}${await runs(it.runs)}</text:p>`;
        }
        while (open.length) { open.pop(); l += '</text:list-item></text:list>'; }
        out += l; continue;
      }
      if (b.k === 'hr') out += '<text:p text:style-name="Horizontal_20_Line"/>';
      else if (b.k === 'pb') out += '<text:p text:style-name="PageBreak"/>';
      else if (b.k === 'table') {
        const n = Math.max(...b.rows.map((r) => r.length));
        out += `<table:table table:name="T${Math.random().toString(36).slice(2, 7)}" table:style-name="Tbl"><table:table-column table:number-columns-repeated="${n}"/>`;
        for (const r of b.rows) { out += '<table:table-row>'; for (const c of r) out += `<table:table-cell table:style-name="${c.bg ? 'Cbg' + c.bg : 'Cell'}" office:value-type="string"${c.colspan ? ` table:number-columns-spanned="${c.colspan}"` : ''}${c.rowspan ? ` table:number-rows-spanned="${c.rowspan}"` : ''}>${(await blockOut(c.blocks)) || '<text:p/>'}</table:table-cell>${'<table:covered-table-cell/>'.repeat(Math.max(0, (c.colspan ?? 1) - 1))}`; out += '</table:table-row>'; }
        out += '</table:table>'; bodyBg(b);
      } else {
        const tag = b.style && /^h[1-6]$/.test(b.style) ? `text:h text:outline-level="${b.style[1]}"` : 'text:p';
        out += `<${tag} text:style-name="${ps(b)}">${await runs(b.runs)}</${tag.split(' ')[0]}>`;
      }
    }
    return out;
  };
  const bgs = new Set<string>();
  const bodyBg = (t: Extract<Block, { k: 'table' }>) => t.rows.forEach((r) => r.forEach((c) => c.bg && bgs.add(c.bg)));
  body = await blockOut(blocks);
  const [w, h] = pageDims(page);
  const f = esc(page.font);
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS} office:version="1.2"><office:font-face-decls><style:font-face style:name="${f}" svg:font-family="${f}"/></office:font-face-decls><office:styles>
<style:default-style style:family="paragraph"><style:paragraph-properties fo:margin-bottom="${(page.paraGap * 0.03528).toFixed(2)}cm" fo:line-height="${Math.round(page.lineHeight * 100)}%"/><style:text-properties style:font-name="${f}" fo:font-size="${page.fontSize}pt"/></style:default-style>
<style:style style:name="Standard" style:family="paragraph" style:class="text"/>
<style:style style:name="Title" style:family="paragraph"><style:text-properties fo:font-size="28pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Subtitle" style:family="paragraph"><style:text-properties fo:font-size="15pt" fo:color="#595959"/></style:style>
${[20, 16, 14, 12, 11, 11].map((sz, i) => `<style:style style:name="Heading_20_${i + 1}" style:display-name="Heading ${i + 1}" style:family="paragraph" style:default-outline-level="${i + 1}"><style:paragraph-properties fo:margin-top="0.4cm" fo:keep-with-next="always"/><style:text-properties fo:font-size="${sz}pt" fo:font-weight="bold" fo:color="${i < 1 ? '#1f3864' : '#2f5496'}"/></style:style>`).join('')}
<style:style style:name="Quotations" style:family="paragraph"><style:paragraph-properties fo:margin-left="1cm" fo:border-left="2pt solid #9aa5b1" fo:padding-left="0.3cm"/><style:text-properties fo:font-style="italic"/></style:style>
<style:style style:name="Preformatted_20_Text" style:family="paragraph"><style:paragraph-properties fo:background-color="#f2f2f2"/><style:text-properties style:font-name="Consolas" fo:font-size="10pt"/></style:style>
<style:style style:name="Horizontal_20_Line" style:family="paragraph"><style:paragraph-properties fo:border-bottom="0.5pt solid #999999"/></style:style>
<style:style style:name="PageBreak" style:family="paragraph"><style:paragraph-properties fo:break-after="page"/></style:style>
<text:list-style style:name="LBul">${Array.from({ length: 9 }, (_, i) => `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char="\u2022"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:margin-left="${(i + 1) * 1.27}cm" fo:text-indent="-0.635cm"/></style:list-level-properties></text:list-level-style-bullet>`).join('')}</text:list-style>
<text:list-style style:name="LCheck">${Array.from({ length: 9 }, (_, i) => `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char=" "><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="nothing" fo:margin-left="${(i + 1) * 0.63}cm" fo:text-indent="0cm"/></style:list-level-properties></text:list-level-style-bullet>`).join('')}</text:list-style>
<text:list-style style:name="LNum">${Array.from({ length: 9 }, (_, i) => `<text:list-level-style-number text:level="${i + 1}" style:num-suffix="." style:num-format="${['1', 'a', 'i'][i % 3]}"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:margin-left="${(i + 1) * 1.27}cm" fo:text-indent="-0.635cm"/></style:list-level-properties></text:list-level-style-number>`).join('')}</text:list-style>
</office:styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="${w}cm" fo:page-height="${h}cm" style:print-orientation="${page.landscape ? 'landscape' : 'portrait'}" fo:margin-top="${page.margin.t}cm" fo:margin-bottom="${page.margin.b}cm" fo:margin-left="${page.margin.l}cm" fo:margin-right="${page.margin.r}cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1">${page.header ? `<style:header><text:p>${esc(fillTokens(page.header, title))}</text:p></style:header>` : ''}${page.footer || page.pageNumbers ? `<style:footer><text:p>${esc(fillTokens(page.footer, title))}${page.pageNumbers ? ' <text:page-number text:select-page="current">1</text:page-number>' : ''}</text:p></style:footer>` : ''}</style:master-page></office:master-styles></office:document-styles>`;
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS} office:version="1.2"><office:automatic-styles>${[...spans].map(([k, n]) => `<style:style style:name="${n}" style:family="text"><style:text-properties ${k}/></style:style>`).join('')}${[...pstyles].map(([k, n]) => { const [base, props] = k.split('|'); return `<style:style style:name="${n}" style:family="paragraph" style:parent-style-name="${base}"><style:paragraph-properties ${props}/></style:style>`; }).join('')}<style:style style:name="Tbl" style:family="table"><style:table-properties style:width="17cm" table:align="margins"/></style:style><style:style style:name="Cell" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="0.5pt solid #bfbfbf"/></style:style>${[...bgs].map((c) => `<style:style style:name="Cbg${c}" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="0.5pt solid #bfbfbf" fo:background-color="#${c}"/></style:style>`).join('')}</office:automatic-styles><office:body><office:text>${body || '<text:p/>'}</office:text></office:body></office:document-content>`;
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
  zip.file('META-INF/manifest.xml', `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>${media.map((m) => `<manifest:file-entry manifest:full-path="${m.name}" manifest:media-type="${m.mime}"/>`).join('')}</manifest:manifest>`);
  zip.file('content.xml', content); zip.file('styles.xml', styles);
  zip.file('meta.xml', `<?xml version="1.0" encoding="UTF-8"?><office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2"><office:meta><dc:title>${esc(title)}</dc:title></office:meta></office:document-meta>`);
  for (const m of media) zip.file(m.name, m.bytes);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.oasis.opendocument.text', compression: 'DEFLATE' });
}

const O = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0', T = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0', S = 'urn:oasis:names:tc:opendocument:xmlns:style:1.0', TB = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0', FO = 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0', D = 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0', X = 'http://www.w3.org/1999/xlink';
export async function odtToHtml(data: ArrayBuffer | Blob): Promise<{ html: string; title: string }> {
  const zip = await JSZip.loadAsync(data);
  const cx = await zip.file('content.xml')?.async('string');
  if (!cx) throw new Error('This is not an OpenDocument text file (.odt).');
  const doc = new DOMParser().parseFromString(cx, 'application/xml');
  const sty = new Map<string, string>(), bold = new Set<string>();
  for (const st of Array.from(doc.getElementsByTagNameNS(S, 'style'))) {
    const name = st.getAttributeNS(S, 'name')!; const tp = st.getElementsByTagNameNS(S, 'text-properties')[0], pp = st.getElementsByTagNameNS(S, 'paragraph-properties')[0], cp = st.getElementsByTagNameNS(S, 'table-cell-properties')[0];
    const css: string[] = [];
    if (tp) {
      if (tp.getAttributeNS(FO, 'font-weight') === 'bold') css.push('font-weight: bold'); if (tp.getAttributeNS(FO, 'font-style') === 'italic') css.push('font-style: italic');
      const ul = tp.getAttributeNS(S, 'text-underline-style'), lt = tp.getAttributeNS(S, 'text-line-through-style');
      if ((ul && ul !== 'none') || (lt && lt !== 'none')) css.push(`text-decoration: ${[ul && ul !== 'none' ? 'underline' : '', lt && lt !== 'none' ? 'line-through' : ''].filter(Boolean).join(' ')}`);
      const c = tp.getAttributeNS(FO, 'color'); if (c) css.push(`color: ${c}`); const bg = tp.getAttributeNS(FO, 'background-color'); if (bg && bg !== 'transparent') css.push(`background-color: ${bg}`);
      const fs = tp.getAttributeNS(FO, 'font-size'); if (fs && fs.endsWith('pt')) css.push(`font-size: ${fs}`); const ff = tp.getAttributeNS(FO, 'font-family') ?? tp.getAttributeNS(S, 'font-name'); if (ff) css.push(`font-family: ${fontStack(ff.replace(/'/g, ''))}`);
      const pos = tp.getAttributeNS(S, 'text-position'); if (pos?.startsWith('super')) css.push('vertical-align: super; font-size: smaller'); else if (pos?.startsWith('sub')) css.push('vertical-align: sub; font-size: smaller');
    }
    if (pp) { const a = pp.getAttributeNS(FO, 'text-align'); if (a && ['center', 'right', 'justify'].includes(a)) css.push(`text-align: ${a}`); const ml = pp.getAttributeNS(FO, 'margin-left'); if (ml && parseFloat(ml) > 0 && ml.endsWith('cm')) css.push(`margin-left: ${Math.round(parseFloat(ml) * 28.35)}pt`); }
    if (cp) { const bg = cp.getAttributeNS(FO, 'background-color'); if (bg && bg !== 'transparent') css.push(`background-color: ${bg}`); }
    sty.set(name, css.join('; ')); void bold;
  }
  const pics = new Map<string, string>();
  const pic = async (href: string) => { if (pics.has(href)) return pics.get(href)!; const f = zip.file(href); if (!f) return ''; const ext = href.split('.').pop()!.toLowerCase(); const mime = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' } as Record<string, string>)[ext]; if (!mime) return ''; const s = `data:${mime};base64,${await f.async('base64')}`; pics.set(href, s); return s; };
  const inl = async (n: Node): Promise<string> => {
    let o = '';
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) { o += esc(c.textContent ?? ''); continue; }
      if (c.nodeType !== 1) continue;
      const e = c as Element, ln = e.localName;
      if (ln === 'span') { const css = sty.get(e.getAttributeNS(T, 'style-name') ?? ''); o += css ? `<span style="${esc(css)}">${await inl(e)}</span>` : await inl(e); }
      else if (ln === 'a') { const h = e.getAttributeNS(X, 'href'); o += h && /^(https?:|mailto:|tel:|#)/i.test(h) ? `<a href="${esc(h)}">${await inl(e)}</a>` : await inl(e); }
      else if (ln === 'line-break') o += '<br>'; else if (ln === 'tab') o += '&emsp;';
      else if (ln === 's') o += '&nbsp;'.repeat(+(e.getAttributeNS(T, 'c') ?? 1));
      else if (ln === 'frame') { const im = e.getElementsByTagNameNS(D, 'image')[0]; const src = im ? await pic(im.getAttributeNS(X, 'href') ?? '') : ''; if (src) { const w = e.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0', 'width'); o += `<img src="${src}"${w && w.endsWith('cm') ? ` width="${Math.round(parseFloat(w) / 0.02646)}"` : ''}>`; } }
    }
    return o;
  };
  const blocks = async (n: Node): Promise<string> => {
    let o = '';
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType !== 1) continue;
      const e = c as Element, ln = e.localName, ns = e.namespaceURI;
      if (ns === T && (ln === 'p' || ln === 'h')) {
        const sn = e.getAttributeNS(T, 'style-name') ?? ''; const css = sty.get(sn); const lvl = ln === 'h' ? Math.min(6, +(e.getAttributeNS(T, 'outline-level') ?? 1)) : /^Title$/.test(sn) ? 0 : 0;
        const tag = ln === 'h' ? `h${lvl}` : 'p';
        if (/PageBreak/.test(sn)) { o += '<div class="pb"></div>'; continue; }
        const html = `<${tag}${css ? ` style="${esc(css)}"` : ''}${sn === 'Title' ? ' data-t="title"' : ''}>${(await inl(e)) || (tag === 'p' ? '<br>' : '')}</${tag}>`;
        o += sn === 'Quotations' ? `<blockquote>${html}</blockquote>` : sn === 'Preformatted_20_Text' ? `<pre>${await inl(e)}</pre>` : html;
      } else if (ns === T && ln === 'list') {
        const ordered = /LNum|Num/.test(e.getAttributeNS(T, 'style-name') ?? '');
        o += `<${ordered ? 'ol' : 'ul'}>${(await Promise.all(Array.from(e.children).filter((x) => x.localName === 'list-item').map(async (li) => { const inner = Array.from(li.children); const first = inner.filter((x) => x.localName === 'p' || x.localName === 'h'); const nested = inner.filter((x) => x.localName === 'list'); return `<li>${(await Promise.all(first.map((p) => inl(p)))).join('<br>')}${(await Promise.all(nested.map((l) => blocks({ childNodes: [l] } as unknown as Node)))).join('')}</li>`; }))).join('')}</${ordered ? 'ol' : 'ul'}>`;
      } else if (ns === TB && ln === 'table') {
        o += '<table><tbody>';
        for (const r of Array.from(e.getElementsByTagNameNS(TB, 'table-row'))) {
          o += '<tr>'; for (const cell of Array.from(r.children).filter((x) => x.localName === 'table-cell')) { const cs = cell.getAttributeNS(TB, 'number-columns-spanned'), rs = cell.getAttributeNS(TB, 'number-rows-spanned'); const css = sty.get(cell.getAttributeNS(TB, 'style-name') ?? ''); o += `<td${cs && +cs > 1 ? ` colspan="${cs}"` : ''}${rs && +rs > 1 ? ` rowspan="${rs}"` : ''}${css ? ` style="${esc(css)}"` : ''}>${(await blocks(cell)) || '<p><br></p>'}</td>`; } o += '</tr>';
        }
        o += '</tbody></table><p><br></p>';
      } else if (ns === T && (ln === 'section' || ln === 'index-body' || ln === 'table-of-content')) o += await blocks(e);
    }
    return o;
  };
  const txt = doc.getElementsByTagNameNS(O, 'text')[0];
  const meta = await zip.file('meta.xml')?.async('string');
  return { html: txt ? await blocks(txt) : '', title: meta ? (/<dc:title>([^<]*)<\/dc:title>/.exec(meta)?.[1] ?? '') : '' };
}

export function standaloneHtml(inner: string, title: string, page: PageSetup): string {
  const [w] = pageDims(page);
  return `<!doctype html>\n<html lang="${esc(page.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{margin:0;background:#f3f4f6}main{box-sizing:border-box;max-width:${w}cm;margin:24px auto;background:${page.color};padding:${page.margin.t}cm ${page.margin.r}cm ${page.margin.b}cm ${page.margin.l}cm;font:${page.fontSize}pt/${page.lineHeight} ${fontStack(page.font)};box-shadow:0 1px 6px rgba(0,0,0,.15)${page.cols > 1 ? `;column-count:${page.cols}` : ''}}img{max-width:100%;height:auto}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:4px 8px}blockquote{border-left:3px solid #9aa5b1;margin-left:0;padding-left:12px;color:#444}pre{background:#f2f2f2;padding:10px}.pb{break-after:page}@media print{body{background:none}main{box-shadow:none;margin:0;max-width:none;padding:0}}</style></head><body><main dir="${page.rtl ? 'rtl' : 'ltr'}">${inner}</main></body></html>`;
}

export async function htmlToEpub(inner: string, title: string, author: string, lang: string): Promise<Blob> {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${inner}`, 'text/html');
  const imgs: { name: string; bytes: Uint8Array; mime: string }[] = [];
  doc.body.querySelectorAll('img').forEach((im) => { const m = /^data:(image\/(png|jpe?g|gif|webp));base64,(.+)$/.exec(im.getAttribute('src') ?? ''); if (!m) { im.remove(); return; } const ext = m[2] === 'jpeg' ? 'jpg' : m[2]!; const name = `img${imgs.length + 1}.${ext}`; imgs.push({ name, bytes: Uint8Array.from(atob(m[3]!), (c) => c.charCodeAt(0)), mime: m[1]! }); im.setAttribute('src', `images/${name}`); });
  doc.body.querySelectorAll('.pb').forEach((n) => n.remove());
  const xhtml = new XMLSerializer().serializeToString(doc.body).replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  const heads = Array.from(doc.body.querySelectorAll('h1,h2')).map((h, i) => { h.id = h.id || `s${i}`; return { id: h.id, t: h.textContent ?? '' }; });
  const body = new XMLSerializer().serializeToString(doc.body).replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '') || xhtml;
  const zip = new JSZip(); const id = 'urn:uuid:' + crypto.randomUUID();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${esc(title)}</dc:title><dc:language>${esc(lang)}</dc:language><dc:creator>${esc(author || 'MeeWord')}</dc:creator><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="book.xhtml" media-type="application/xhtml+xml"/><item id="css" href="book.css" media-type="text/css"/>${imgs.map((m, i) => `<item id="i${i}" href="images/${m.name}" media-type="${m.mime}"/>`).join('')}</manifest><spine><itemref idref="c1"/></spine></package>`);
  zip.file('OEBPS/book.css', 'body{font-family:serif;line-height:1.5}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #999;padding:3px 6px}');
  const wrapX = (b: string, t: string) => `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${esc(t)}</title><link rel="stylesheet" href="book.css"/></head><body>${b}</body></html>`;
  zip.file('OEBPS/book.xhtml', wrapX(body, title));
  zip.file('OEBPS/nav.xhtml', wrapX(`<nav epub:type="toc"><h1>Contents</h1><ol>${(heads.length ? heads : [{ id: '', t: title }]).map((h) => `<li><a href="book.xhtml${h.id ? '#' + h.id : ''}">${esc(h.t)}</a></li>`).join('')}</ol></nav>`, 'Contents'));
  for (const m of imgs) zip.file(`OEBPS/images/${m.name}`, m.bytes);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
}

import JSZip from 'jszip';
import type { Block, Cell, Mark, Run } from './model';
import { mathToOmml } from './omml';
import type { Comment } from '../store';
import { DEFAULT_PAGE, fillTokens, pageDims, type PageSetup } from './page';

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tw = (cm: number) => Math.round(cm * 566.93);
export type ImgBytes = { bytes: Uint8Array; ext: 'png' | 'jpeg' | 'gif' | 'bmp' };
export type ImageResolver = (src: string) => Promise<ImgBytes | null>;
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** Reads data: pictures Word understands as they are. The browser passes a richer resolver (webp, svg) that redraws them as PNG. */
export const basicImages: ImageResolver = async (src) => {
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src);
  return m ? { bytes: b64(m[2]!), ext: (m[1]!.toLowerCase().replace('jpg', 'jpeg') as ImgBytes['ext']) } : null;
};

const STYLES = [['title', 'Title'], ['subtitle', 'Subtitle'], ['h1', 'Heading1'], ['h2', 'Heading2'], ['h3', 'Heading3'], ['h4', 'Heading4'], ['h5', 'Heading5'], ['h6', 'Heading6'], ['quote', 'Quote'], ['code', 'Code']] as const;
const styleId = (s?: string) => STYLES.find((x) => x[0] === s)?.[1];
const fontName = (f: string) => f;

type Num = { ordered: boolean; fmt?: string };
type Ctx = { rels: string[]; media: Map<string, { name: string; img: ImgBytes }>; imgId: number; relId: number; nums: Num[]; resolve: ImageResolver; notes: string[]; rev: number; comments: Comment[]; cmLeft: Map<string, number>; cmOpen: Set<string>; last?: { ordered: boolean; level: number; num: number; fmt?: string } };

function rPr(r: Extract<Run, { t: string }>, base?: { b?: boolean }, link = false) {
  let x = link ? '<w:rStyle w:val="Hyperlink"/>' : '';
  const font = r.code ? 'Consolas' : r.font;
  if (font) x += `<w:rFonts w:ascii="${esc(fontName(font))}" w:hAnsi="${esc(fontName(font))}" w:cs="${esc(fontName(font))}" w:eastAsia="${esc(fontName(font))}"/>`;
  if (r.b || base?.b) x += '<w:b/><w:bCs/>';
  if (r.i) x += '<w:i/><w:iCs/>';
  if (r.caps === 'up') x += '<w:caps/>'; else if (r.caps === 'small') x += '<w:smallCaps/>';
  if (r.s) x += '<w:strike/>';
  if (r.color) x += `<w:color w:val="${r.color}"/>`;
  if (r.sp) x += `<w:spacing w:val="${Math.round(r.sp * 20)}"/>`;
  if (r.size) x += `<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>`;
  if (r.u) x += `<w:u w:val="${({ double: 'double', dotted: 'dotted', dashed: 'dash', wavy: 'wave' } as Record<string, string>)[r.uu ?? ''] ?? 'single'}"/>`;
  if (r.bg) x += `<w:shd w:val="clear" w:color="auto" w:fill="${r.bg}"/>`;
  if (r.sup) x += '<w:vertAlign w:val="superscript"/>'; else if (r.sub) x += '<w:vertAlign w:val="subscript"/>';
  return x ? `<w:rPr>${x}</w:rPr>` : '';
}

async function runsXml(runs: Run[], ctx: Ctx, base?: { b?: boolean }): Promise<string> {
  let out = '', cur: string | undefined;
  const cmNo = (id?: string) => ctx.comments.findIndex((c) => c.id === id);
  // a comment can run over several paragraphs: open it at its first run, close it after its last one
  const cmEnd = () => { if (cur === undefined) return; const n = cmNo(cur), left = (ctx.cmLeft.get(cur) ?? 1) - 1; ctx.cmLeft.set(cur, left); if (!left) out += `<w:commentRangeEnd w:id="${n}"/><w:r><w:commentReference w:id="${n}"/></w:r>`; cur = undefined; };
  for (let i = 0; i < runs.length; i++) {
    cmEnd(); const cm = (runs[i] as { cm?: string }).cm;
    if (cm && cmNo(cm) >= 0) { cur = cm; if (!ctx.cmOpen.has(cm)) { ctx.cmOpen.add(cm); out += `<w:commentRangeStart w:id="${cmNo(cm)}"/>`; } }
    const r = runs[i]!;
    if ('br' in r) { out += '<w:r><w:br/></w:r>'; continue; }
    if ('img' in r) {
      const im = await ctx.resolve(r.img.src);
      if (!im) { if (r.img.alt) out += `<w:r><w:t xml:space="preserve">${esc(`[${r.img.alt}]`)}</w:t></w:r>`; continue; }
      const id = ++ctx.imgId, name = `image${id}.${im.ext === 'jpeg' ? 'jpg' : im.ext}`;
      ctx.media.set(name, { name, img: im });
      const rid = `rIdImg${id}`; ctx.rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
      const cx = Math.round(Math.max(8, r.img.w) * 9525), cy = Math.round(Math.max(8, r.img.h) * 9525);
      out += `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${esc(r.img.alt)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
      continue;
    }
    const isLink = !!r.href && /^(https?:|mailto:|tel:)/i.test(r.href);
    let t: string;
    if (r.fn !== undefined) { ctx.notes.push(r.fn); t = `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="${ctx.notes.length}"/></w:r>`; }
    else if (r.mml) { const m = new DOMParser().parseFromString(r.mml, 'text/html').querySelector('math'); t = m ? mathToOmml(m) : ''; }
    else t = `<w:r>${rPr(r, base, isLink)}<w:${r.del ? 'delText' : 't'} xml:space="preserve">${esc(r.t)}</w:${r.del ? 'delText' : 't'}></w:r>`;
    const mark = (tag: string, m: Mark) => `<w:${tag} w:id="${1000 + ++ctx.rev}" w:author="${esc(m.by)}" w:date="${iso(m.at)}">${t}</w:${tag}>`;
    if (r.del) t = mark('del', r.del); if (r.ins) t = mark('ins', r.ins);
    if (isLink && r.href) {
      const rid = `rIdLink${++ctx.relId}`; ctx.rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(r.href)}" TargetMode="External"/>`);
      out += `<w:hyperlink r:id="${rid}">${t}</w:hyperlink>`;
    } else out += t;
  }
  cmEnd();
  return out;
}

const iso = (at: number) => new Date(at).toISOString().replace(/\.\d+Z$/, 'Z');
const JC = { left: 'left', center: 'center', right: 'right', justify: 'both' } as const;

async function blockXml(b: Block, ctx: Ctx): Promise<string> {
  if (b.k === 'hr') { ctx.last = undefined; return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="999999"/></w:pBdr></w:pPr></w:p>'; }
  if (b.k === 'pb') { ctx.last = undefined; return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'; }
  if (b.k === 'table') { ctx.last = undefined; return tableXml(b.rows, ctx); }
  if (b.k === 'p') {
    ctx.last = undefined;
    let pp = '';
    const sid = styleId(b.style); if (sid) pp += `<w:pStyle w:val="${sid}"/>`;
    if (b.bd) pp += `<w:pBdr>${['top', 'left', 'bottom', 'right'].map((x) => `<w:${x} w:val="single" w:sz="6" w:space="4" w:color="${b.bd}"/>`).join('')}</w:pBdr>`;
    if (b.bg) pp += `<w:shd w:val="clear" w:color="auto" w:fill="${b.bg}"/>`;
    if (b.rtl) pp += '<w:bidi/>';
    if (b.mt !== undefined || b.mb !== undefined || b.lh) pp += `<w:spacing${b.mt !== undefined ? ` w:before="${Math.round(b.mt * 20)}"` : ''}${b.mb !== undefined ? ` w:after="${Math.round(b.mb * 20)}"` : ''}${b.lh ? ` w:line="${Math.round(b.lh * 240)}" w:lineRule="auto"` : ''}/>`;
    const L = b.ml ?? (b.indent ? b.indent * 36 : 0);
    if (L || b.mr || b.ti) pp += `<w:ind${L ? ` w:left="${Math.round(L * 20)}"` : ''}${b.mr ? ` w:right="${Math.round(b.mr * 20)}"` : ''}${b.ti ? (b.ti > 0 ? ` w:firstLine="${Math.round(b.ti * 20)}"` : ` w:hanging="${Math.round(-b.ti * 20)}"`) : ''}/>`;
    if (b.align) pp += `<w:jc w:val="${JC[b.align]}"/>`;
    return `<w:p>${pp ? `<w:pPr>${pp}</w:pPr>` : ''}${await runsXml(b.runs, ctx)}</w:p>`;
  }
  // list item: a new numbering instance restarts the count whenever a new numbered list begins
  const lvl = Math.min(8, b.level);
  let num: number;
  if (b.checked !== undefined) num = 0;
  else if (!ctx.last || ctx.last.ordered !== b.ordered || (b.level === ctx.last.level && b.fmt !== ctx.last.fmt)) { ctx.nums.push({ ordered: b.ordered, fmt: b.fmt }); num = ctx.nums.length; }
  else num = ctx.last.num;
  ctx.last = b.checked !== undefined ? undefined : { ordered: b.ordered, level: b.level, num, fmt: b.fmt };
  const box = b.checked === undefined ? '' : `<w:r><w:t xml:space="preserve">${b.checked ? '\u2611' : '\u2610'} </w:t></w:r>`;
  const pp = b.checked !== undefined ? `<w:ind w:left="${360 + lvl * 360}"/>` : `<w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${num}"/></w:numPr>`;
  return `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/>${pp}${b.align ? `<w:jc w:val="${JC[b.align]}"/>` : ''}</w:pPr>${box}${await runsXml(b.runs, ctx)}</w:p>`;
}

async function tableXml(rows: Cell[][], ctx: Ctx): Promise<string> {
  const cols = Math.max(...rows.map((r) => r.reduce((n, c) => n + (c.colspan ?? 1), 0)));
  const carry: number[] = new Array(cols).fill(0); // rows still covered from above by a merged cell
  let x = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join('')}</w:tblBorders><w:tblLayout w:type="autofit"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${'<w:gridCol w:w="2000"/>'.repeat(cols)}</w:tblGrid>`;
  for (const row of rows) {
    x += '<w:tr>';
    let col = 0, ci = 0;
    while (col < cols) {
      if (carry[col]! > 0) { x += '<w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>'; carry[col]!--; col++; continue; }
      const c = row[ci++]; if (!c) { x += '<w:tc><w:p/></w:tc>'; col++; continue; }
      const span = c.colspan ?? 1;
      let pr = `<w:tcW w:w="0" w:type="auto"/>`;
      if (span > 1) pr += `<w:gridSpan w:val="${span}"/>`;
      if ((c.rowspan ?? 1) > 1) { pr += '<w:vMerge w:val="restart"/>'; for (let k = 0; k < span; k++) carry[col + k] = c.rowspan! - 1; }
      if (c.bg) pr += `<w:shd w:val="clear" w:color="auto" w:fill="${c.bg}"/>`;
      let inner = ''; for (const bl of c.blocks) inner += await blockXml(bl, ctx);
      x += `<w:tc><w:tcPr>${pr}</w:tcPr>${inner || '<w:p/>'}</w:tc>`;
      col += span;
    }
    x += '</w:tr>';
  }
  return x + '</w:tbl><w:p/>';
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';

function stylesXml(p: PageSetup) {
  const f = esc(p.font), sz = Math.round(p.fontSize * 2), hf = esc(p.headFont || p.font), ac = (p.accent || '#2f5496').replace('#', '');
  const h = (id: string, name: string, size: number, color: string, before: number) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="120"/><w:outlineLvl w:val="${Number(id.slice(-1)) - 1}"/></w:pPr><w:rPr><w:rFonts w:ascii="${hf}" w:hAnsi="${hf}" w:cs="${hf}"/><w:b/><w:color w:val="${p.accent ? ac : color}"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="${esc(p.lang)}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${Math.round(p.paraGap * 20)}" w:line="${Math.round(p.lineHeight * 240)}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:sz w:val="56"/><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:color w:val="595959"/><w:sz w:val="30"/></w:rPr></w:style>
${h('Heading1', 'heading 1', 40, '1F3864', 360)}${h('Heading2', 'heading 2', 32, '2F5496', 280)}${h('Heading3', 'heading 3', 28, '2F5496', 240)}${h('Heading4', 'heading 4', 24, '2F5496', 200)}${h('Heading5', 'heading 5', 22, '2F5496', 200)}${h('Heading6', 'heading 6', 22, '595959', 200)}
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="9AA5B1"/></w:pBdr><w:ind w:left="480"/></w:pPr><w:rPr><w:i/><w:color w:val="404040"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:after="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="40"/></w:pPr></w:style></w:styles>`;
}

/** CSS list marker to Word's numbering format or bullet character (and back, for import). */
export const LIST_FMT: Record<string, string> = { decimal: 'decimal', 'lower-alpha': 'lowerLetter', 'upper-alpha': 'upperLetter', 'lower-roman': 'lowerRoman', 'upper-roman': 'upperRoman', 'decimal-leading-zero': 'decimalZero', disc: '\u2022', circle: 'o', square: '\u25aa' };
const xe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
function numberingXml(nums: Num[]) {
  const fmts = ['decimal', 'lowerLetter', 'lowerRoman'];
  const bullets = ['\u2022', 'o', '\u25aa'];
  const lvls = (ordered: boolean, own?: string) => Array.from({ length: 9 }, (_, i) => ordered
    ? `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${(i === 0 && own && LIST_FMT[own]) || fmts[i % 3]}"/><w:lvlText w:val="%${i + 1}."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 + i * 360}" w:hanging="360"/></w:pPr></w:lvl>`
    : `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${i === 0 && own ? xe(LIST_FMT[own] ?? own) : bullets[i % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 + i * 360}" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/></w:rPr></w:lvl>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${lvls(false)}</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="multilevel"/>${lvls(true)}</w:abstractNum>${nums.map((n, i) => n.fmt ? `<w:abstractNum w:abstractNumId="${i + 3}"><w:multiLevelType w:val="hybridMultilevel"/>${lvls(n.ordered, n.fmt)}</w:abstractNum>` : '').join('')}${nums.map((n, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${n.fmt ? i + 3 : n.ordered ? 2 : 1}"/>${n.ordered ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ''}</w:num>`).join('')}</w:numbering>`;
}

export async function modelToDocx(blocks: Block[], page: PageSetup = DEFAULT_PAGE, title = 'Document', resolve: ImageResolver = basicImages, comments: Comment[] = []): Promise<Blob> {
  const ctx: Ctx = { rels: [], media: new Map(), imgId: 0, relId: 0, nums: [], resolve, notes: [], rev: 0, comments, cmLeft: new Map(), cmOpen: new Set() };
  const count = (bs: Block[]) => bs.forEach((b) => { if (b.k === 'table') b.rows.forEach((r) => r.forEach((c) => count(c.blocks))); else if ('runs' in b) b.runs.forEach((r) => { const id = (r as { cm?: string }).cm; if (id) ctx.cmLeft.set(id, (ctx.cmLeft.get(id) ?? 0) + 1); }); });
  count(blocks);
  let body = '';
  for (const b of blocks) body += await blockXml(b, ctx);
  const [w, h] = pageDims(page);
  const hf = (s: string, kind: 'header' | 'footer') => {
    const t = fillTokens(s, title);
    const num = kind === 'footer' && page.pageNumbers ? '<w:r><w:t xml:space="preserve">Page </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>' : '';
    if (!t && !num) return '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${kind === 'header' ? 'hdr' : 'ftr'} ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${t ? `<w:r><w:rPr><w:color w:val="7F7F7F"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${esc(t)}${num ? '   ' : ''}</w:t></w:r>` : ''}${num}</w:p></w:${kind === 'header' ? 'hdr' : 'ftr'}>`;
  };
  const header = hf(page.header, 'header'), footer = hf(page.footer, 'footer');
  const sect = `<w:sectPr>${header ? '<w:headerReference w:type="default" r:id="rIdHdr"/>' : ''}${footer ? '<w:footerReference w:type="default" r:id="rIdFtr"/>' : ''}<w:pgSz w:w="${tw(w)}" w:h="${tw(h)}"${page.landscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(page.margin.t)}" w:right="${tw(page.margin.r)}" w:bottom="${tw(page.margin.b)}" w:left="${tw(page.margin.l)}" w:header="720" w:footer="720" w:gutter="0"/>${page.cols > 1 ? `<w:cols w:num="${page.cols}" w:space="720"/>` : ''}${page.firstPlain ? '<w:titlePg/>' : ''}</w:sectPr>`;
  const note = (kind: 'comments' | 'footnotes', inner: string) => { zip.file(`word/${kind}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${kind} ${NS}>${inner}</w:${kind}>`); rels.push(`<Relationship Id="rId_${kind}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="${kind}.xml"/>`); return `<Override PartName="/word/${kind}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`; };
  const para = (s: string) => `<w:p><w:r><w:t xml:space="preserve">${esc(s)}</w:t></w:r></w:p>`;
  const zip = new JSZip();
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Default Extension="bmp" ContentType="image/bmp"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>${header ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : ''}${footer ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
  zip.file('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>MeeDoc</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>`);
  const rels = ['<Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>', '<Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>'];
  let extra = '';
  if (ctx.cmOpen.size) extra += note('comments', comments.map((c, i) => ctx.cmOpen.has(c.id) ? `<w:comment w:id="${i}" w:author="${esc(c.by)}" w:initials="${esc(c.by.slice(0, 1).toUpperCase())}" w:date="${iso(c.at)}">${c.text.split('\n').map(para).join('')}${(c.replies ?? []).map((r) => para(`${r.by}: ${r.text}`)).join('')}</w:comment>` : '').join(''));
  if (ctx.notes.length) extra += note('footnotes', `<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${ctx.notes.map((t, i) => `<w:footnote w:id="${i + 1}"><w:p><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> ${esc(t)}</w:t></w:r></w:p></w:footnote>`).join('')}`);
  zip.file('[Content_Types].xml', ct.replace('</Types>', extra + '</Types>'));
  if (header) { rels.push('<Relationship Id="rIdHdr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'); zip.file('word/header1.xml', header); }
  if (footer) { rels.push('<Relationship Id="rIdFtr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'); zip.file('word/footer1.xml', footer); }
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.concat(ctx.rels).join('')}</Relationships>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body || '<w:p/>'}${sect}</w:body></w:document>`);
  zip.file('word/styles.xml', stylesXml(page));
  zip.file('word/numbering.xml', numberingXml(ctx.nums.length ? ctx.nums : [{ ordered: false }]));
  for (const m of ctx.media.values()) zip.file(`word/media/${m.name}`, m.img.bytes);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
}

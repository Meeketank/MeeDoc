// The .meedoc file: one JSON file holding the text, formatting, pictures, page setup and comments.
import { sanitizeHtml } from './io/sanitize';
import { DEFAULT_PAGE, SIZES, type PageSetup } from './io/page';
import type { Comment, DocRec } from './store';
import { countWords, newDoc } from './store';
import { sealText, unsealText } from './meeseal';

export const MEEDOC_MIME = 'application/vnd.meebuilds.meedoc+json';
export type MeeDocFile = { format: 'meedoc'; version: 1; title: string; created: number; updated: number; page: PageSetup; comments: Comment[]; html: string };

export const toFile = (d: DocRec): string => JSON.stringify({ format: 'meedoc', version: 1, title: d.title, created: d.created, updated: d.updated, page: d.page, comments: d.comments, html: d.html } satisfies MeeDocFile);

/** The .meedoc as it is stored: sealed, so other programs cannot read it. */
export const sealDoc = (d: DocRec) => sealText(toFile(d));
/** Opens a sealed or older plain .meedoc. */
export const openDoc = async (b: Uint8Array, base?: Partial<DocRec>) => fromFile(await unsealText(b), base);

const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
/** Reads a .meedoc file. Everything is checked and the text is cleaned, so an edited or hostile file cannot run code. */
export function fromFile(text: string, base?: Partial<DocRec>): DocRec {
  let j: Partial<MeeDocFile>;
  try { j = JSON.parse(text); } catch { throw new Error('This is not a MeeDoc file.'); }
  if (!j || (j.format !== 'meedoc' && j.format !== 'meeword') || typeof j.html !== 'string') throw new Error('This is not a MeeDoc file.');
  const p = (j.page ?? {}) as Partial<PageSetup>, m = (p.margin ?? {}) as Partial<PageSetup['margin']>;
  const page: PageSetup = {
    ...DEFAULT_PAGE,
    size: p.size && p.size in SIZES ? p.size : 'A4', landscape: !!p.landscape,
    margin: { t: num(m.t, 2.54, 0, 10), r: num(m.r, 2.54, 0, 10), b: num(m.b, 2.54, 0, 10), l: num(m.l, 2.54, 0, 10) },
    cols: Math.round(num(p.cols, 1, 1, 4)), color: /^#[0-9a-f]{6}$/i.test(p.color ?? '') ? p.color! : '#ffffff',
    header: str(p.header, 300), footer: str(p.footer, 300), watermark: str(p.watermark, 40), pageNumbers: !!p.pageNumbers, firstPlain: !!p.firstPlain, border: !!p.border,
    font: str(p.font, 60) || 'Calibri', fontSize: num(p.fontSize, 11, 6, 72), lineHeight: num(p.lineHeight, 1.15, 0.8, 4), paraGap: num(p.paraGap, 8, 0, 72), rtl: !!p.rtl, lang: str(p.lang, 12) || 'en', headFont: str(p.headFont, 60), accent: /^#[0-9a-f]{6}$/i.test(p.accent ?? '') ? p.accent! : '',
  };
  const html = sanitizeHtml(j.html);
  const comments = Array.isArray(j.comments) ? j.comments.slice(0, 500).map((c) => ({ id: str(c.id, 60), text: str(c.text, 5000), by: str(c.by, 80), at: num(c.at, 0, 0, 9e15), resolved: !!c.resolved, quote: str(c.quote, 200), replies: Array.isArray(c.replies) ? c.replies.slice(0, 100).map((r) => ({ text: str(r.text, 5000), by: str(r.by, 80), at: num(r.at, 0, 0, 9e15) })) : [] })) : [];
  const d = newDoc(str(j.title, 200) || 'Untitled document', html, page);
  return { ...d, comments, created: num(j.created, Date.now(), 0, 9e15), updated: num(j.updated, Date.now(), 0, 9e15), words: countWords(new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''), ...base };
}

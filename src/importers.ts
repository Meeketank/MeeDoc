import { sanitizeHtml } from './io/sanitize';
import { docxToHtml } from './io/docximport';
import { odtToHtml } from './io/odf';
import { csvToHtml, mdToHtml, rtfToHtml, txtToHtml } from './io/text';
import { fromFile } from './meedocfile';
import { unsealText } from './meeseal';
import { countWords, newDoc, type DocRec } from './store';

export const IMPORT_ACCEPT = '.meedoc,.docx,.odt,.rtf,.md,.markdown,.txt,.html,.htm,.csv,.tsv,.epub';
const stem = (n: string) => n.replace(/\.[^.]+$/, '') || 'Imported document';
const plainOf = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
const decode = async (f: File) => { const buf = await f.arrayBuffer(); const u8 = new Uint8Array(buf); if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf); try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); } };

/** Turns any supported file into a new MeeDoc document. Throws a readable message if the file cannot be read. */
export async function importFile(f: File): Promise<DocRec> {
  const ext = (f.name.split('.').pop() ?? '').toLowerCase();
  if (f.size > 120 * 1024 * 1024) throw new Error('That file is too large to open in the browser (limit 120 MB).');
  let html = '', title = stem(f.name); let page: Partial<DocRec['page']> | undefined, comments: DocRec['comments'] = [];
  if (ext === 'meedoc') return fromFile(await unsealText(new Uint8Array(await f.arrayBuffer())).catch(() => decode(f)), { id: newDoc().id, driveId: undefined, dirty: true });
  if (ext === 'docx' || ext === 'dotx') { const r = await docxToHtml(await f.arrayBuffer()); html = r.html; page = r.page; comments = r.comments; if (r.title) title = r.title; }
  else if (ext === 'odt' || ext === 'ott') { const r = await odtToHtml(await f.arrayBuffer()); html = r.html; if (r.title) title = r.title; }
  else if (ext === 'rtf') html = rtfToHtml(await decode(f));
  else if (ext === 'md' || ext === 'markdown') html = mdToHtml(await decode(f));
  else if (ext === 'html' || ext === 'htm') { const t = await decode(f); const d = new DOMParser().parseFromString(t, 'text/html'); if (d.title) title = d.title; html = d.body.innerHTML; }
  else if (ext === 'csv' || ext === 'tsv') html = csvToHtml(await decode(f));
  else if (ext === 'epub') { const { default: JSZip } = await import('jszip'); const z = await JSZip.loadAsync(await f.arrayBuffer()); const names = Object.keys(z.files).filter((n) => /\.(x?html?)$/i.test(n) && !/nav|toc/i.test(n)).sort(); html = (await Promise.all(names.map(async (n) => { const d = new DOMParser().parseFromString(await z.file(n)!.async('string'), 'text/html'); return d.body.innerHTML; }))).join(''); }
  else if (ext === 'doc' || ext === 'pdf' || ext === 'pages') throw new Error(ext === 'pdf' ? 'PDF files are scans of pages, not text documents. Convert it to Word first with MeePDF (meepdf.meeket.in), then open the .docx here.' : `.${ext} files cannot be read in a browser. Save it as .docx from the app that made it, then open that.`);
  else html = txtToHtml(await decode(f));
  html = sanitizeHtml(html) || '<p><br></p>';
  const d = newDoc(title.slice(0, 200), html, page);
  d.words = countWords(plainOf(html)); d.dirty = true; d.comments = comments;
  return d;
}

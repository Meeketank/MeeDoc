import { htmlToModel } from './io/model';
import { modelToDocx, type ImageResolver, type ImgBytes } from './io/docx';
import { modelToOdt, htmlToEpub, standaloneHtml } from './io/odf';
import { modelToMd, modelToRtf, modelToTxt, modelToCsv } from './io/text';
import { sealDoc } from './meedocfile';
import type { DocRec } from './store';

/** Pictures Word and OpenDocument cannot hold (webp, svg) are redrawn as PNG first. */
export const browserImages: ImageResolver = async (src) => {
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src);
  if (m) return { bytes: Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0)), ext: m[1]!.toLowerCase().replace('jpg', 'jpeg') as ImgBytes['ext'] };
  if (!/^data:image\//i.test(src) && !/^https:\/\//i.test(src)) return null;
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = src; });
    const c = document.createElement('canvas'); c.width = img.naturalWidth || 400; c.height = img.naturalHeight || 300;
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const b64 = c.toDataURL('image/png').split(',')[1]!; return { bytes: Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)), ext: 'png' };
  } catch { return null; }
};

export type ExportKind = 'meedoc' | 'docx' | 'odt' | 'pdf' | 'html' | 'md' | 'txt' | 'rtf' | 'epub' | 'csv';
export const EXPORTS: { kind: ExportKind; label: string; hint: string }[] = [
  { kind: 'meedoc', label: 'MeeDoc (.meedoc)', hint: 'Everything, to open again here' },
  { kind: 'docx', label: 'Word (.docx)', hint: 'Microsoft Word, Google Docs, LibreOffice' },
  { kind: 'pdf', label: 'PDF (.pdf)', hint: 'Opens the print window, choose Save as PDF' },
  { kind: 'odt', label: 'OpenDocument (.odt)', hint: 'LibreOffice, Google Docs' },
  { kind: 'html', label: 'Web page (.html)', hint: 'One file, pictures included' },
  { kind: 'md', label: 'Markdown (.md)', hint: 'Notes apps, GitHub' },
  { kind: 'txt', label: 'Plain text (.txt)', hint: 'No formatting' },
  { kind: 'rtf', label: 'Rich text (.rtf)', hint: 'Older Word, TextEdit' },
  { kind: 'epub', label: 'E-book (.epub)', hint: 'Phones and e-readers' },
  { kind: 'csv', label: 'First table (.csv)', hint: 'Excel, Google Sheets' },
];
export const safeName = (t: string) => (t.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 80) || 'Document');

export async function exportDoc(d: DocRec, kind: ExportKind, author = ''): Promise<{ blob: Blob; name: string } | null> {
  const name = safeName(d.title), model = htmlToModel(d.html);
  const T = (s: string, t: string) => new Blob([s], { type: t });
  switch (kind) {
    case 'meedoc': return { blob: new Blob([await sealDoc(d) as BlobPart], { type: 'application/octet-stream' }), name: name + '.meedoc' };
    case 'docx': return { blob: await modelToDocx(htmlToModel(d.html, true), d.page, d.title, browserImages, d.comments), name: name + '.docx' };
    case 'odt': return { blob: await modelToOdt(model, d.page, d.title, browserImages), name: name + '.odt' };
    case 'html': return { blob: T(standaloneHtml(d.html, d.title, d.page), 'text/html;charset=utf-8'), name: name + '.html' };
    case 'md': return { blob: T(modelToMd(model), 'text/markdown;charset=utf-8'), name: name + '.md' };
    case 'txt': return { blob: T(modelToTxt(model), 'text/plain;charset=utf-8'), name: name + '.txt' };
    case 'rtf': return { blob: T(modelToRtf(model), 'application/rtf'), name: name + '.rtf' };
    case 'csv': { const c = modelToCsv(model); return c ? { blob: T(c, 'text/csv;charset=utf-8'), name: name + '.csv' } : null; }
    case 'epub': return { blob: await htmlToEpub(d.html, d.title, author, d.page.lang), name: name + '.epub' };
    default: return null;
  }
}
export function download(blob: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }

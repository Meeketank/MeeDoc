import { h, toast } from './ui/dom';
import { icon, modal } from './editor/ui';
import { TEMPLATES, type Template } from './templates';
import { listDocs, type DocRec } from './store';
import { sanitizeHtml } from './io/sanitize';
import { IMPORT_ACCEPT } from './importers';

const ago = (t: number) => { const s = (Date.now() - t) / 1000; if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`; return new Date(t).toLocaleDateString(); };
const thumb = (html: string, page?: DocRec['page'], accent?: string) => { const d = h('div.thumb', { style: { background: page?.color ?? '#fff' } }); const inner = h('div.thumbin', { style: { fontFamily: page?.font } }); inner.innerHTML = sanitizeHtml(html.slice(0, 2500)); d.append(inner); if (accent) d.style.borderTop = `4px solid ${accent}`; return d; };

export type HomeHost = { open(id: string): void; create(t: Template): void; importFiles(f: File[]): void; remove(id: string): Promise<void>; rename(id: string, name: string): Promise<void>; star(id: string): Promise<void>; duplicate(id: string): Promise<void>; driveButton(): HTMLElement };

export async function renderHome(root: HTMLElement, host: HomeHost) {
  const docs = await listDocs();
  let query = '', group: string = 'All';
  const file = h('input', { type: 'file', accept: IMPORT_ACCEPT, multiple: true, hidden: true, onchange: () => { if (file.files?.length) host.importFiles(Array.from(file.files)); file.value = ''; } }) as HTMLInputElement;
  const search = h('input.search', { type: 'search', placeholder: 'Search your documents', 'aria-label': 'Search your documents', oninput: () => { query = search.value.toLowerCase(); drawDocs(); } }) as HTMLInputElement;
  const docsBox = h('div.docgrid'), tplBox = h('div.tplgrid'), tabs = h('div.tabs.cats');
  const drawTpl = () => { tabs.replaceChildren(...['All', 'Everyday', 'Work', 'School', 'Fun'].map((g) => h('button.tab' + (g === group ? '.on' : ''), { type: 'button', onclick: () => { group = g; drawTpl(); } }, g))); tplBox.replaceChildren(...TEMPLATES.filter((t) => group === 'All' || t.group === group).map((t) => h('button.tpl', { type: 'button', onclick: () => host.create(t) }, thumb(t.html, { ...t.page, color: t.page?.color ?? '#fff', font: t.page?.font } as DocRec['page'], t.accent), h('b', t.name), h('small', t.blurb)))); };
  const drawDocs = () => {
    const list = docs.filter((d) => !query || d.title.toLowerCase().includes(query)).sort((a, b) => Number(!!b.star) - Number(!!a.star) || b.updated - a.updated);
    docsBox.replaceChildren(...(list.length ? list.map((d) => {
      const menu = h('button.ib.more', { type: 'button', 'aria-label': `Options for ${d.title}`, onclick: (e: Event) => { e.stopPropagation(); docMenu(d, menu); } }, icon('menu', 16));
      return h('div.doccard', { tabindex: 0, role: 'button', onclick: () => host.open(d.id), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') host.open(d.id); } }, thumb(d.html, d.page), h('div.docmeta', h('b', (d.star ? '\u2605 ' : '') + d.title), h('small', `${ago(d.updated)} · ${d.words} words${d.driveId ? ' · in Drive' : ''}`)), menu);
    }) : [h('p.hint.empty', docs.length ? 'No document matches that search.' : 'Your documents show here. Start from a template below, or open a file you already have.')]));
  };
  function docMenu(d: DocRec, anchor: HTMLElement) {
    const run = (f: () => Promise<void> | void) => async () => { dlg(); await f(); const fresh = await listDocs(); docs.splice(0, docs.length, ...fresh); drawDocs(); };
    const dlg = modal(d.title, h('div.menu.inline',
      h('button.mi', { type: 'button', onclick: () => { dlg(); host.open(d.id); } }, icon('open', 16), h('span.milabel', 'Open')),
      h('button.mi', { type: 'button', onclick: run(() => host.star(d.id)) }, icon('star', 16), h('span.milabel', d.star ? 'Remove star' : 'Star')),
      h('button.mi', { type: 'button', onclick: () => { dlg(); const t = h('input', { type: 'text', value: d.title, maxLength: 200 }) as HTMLInputElement; modal('Rename', t, [{ label: 'Cancel' }, { label: 'Rename', primary: true, run: () => { void host.rename(d.id, t.value.trim() || d.title).then(async () => { docs.splice(0, docs.length, ...(await listDocs())); drawDocs(); }); } }]); } }, icon('suggest', 16), h('span.milabel', 'Rename')),
      h('button.mi', { type: 'button', onclick: run(() => host.duplicate(d.id)) }, icon('copy', 16), h('span.milabel', 'Make a copy')),
      h('button.mi', { type: 'button', onclick: () => { dlg(); modal('Delete this document?', h('p', `"${d.title}" will be deleted. This cannot be undone.${d.driveId ? ' The copy in your Drive is removed too.' : ''}`), [{ label: 'Cancel' }, { label: 'Delete', primary: true, run: () => { void host.remove(d.id).then(async () => { docs.splice(0, docs.length, ...(await listDocs())); drawDocs(); toast('Deleted.'); }); } }]); } }, icon('trash', 16), h('span.milabel', 'Delete'))));
    void anchor;
  }
  const drop = h('div.dropzone', icon('upload', 22), h('div', h('b', 'Open a file'), h('small', 'Drop Word, Google Docs (.docx), OpenDocument, RTF, Markdown, HTML, text, CSV, EPUB or .meedoc here, or click to choose.')));
  drop.tabIndex = 0; drop.setAttribute('role', 'button'); drop.onclick = () => file.click(); drop.onkeydown = (e) => { if (e.key === 'Enter') file.click(); };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over'); drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer?.files.length) host.importFiles(Array.from(e.dataTransfer.files)); };
  const hero = h('section.hero.mhero', h('div.wrap', h('h1', 'Write anything. Open anything.'), h('p', 'A free document editor that opens Word and Google Docs files, saves them back, and keeps a private copy in your own Drive. No watermark. No sign-in needed.'),
    h('div.heroacts', h('button.btn.big.inline', { type: 'button', onclick: () => host.create(TEMPLATES[0]!) }, icon('plus', 18), ' New blank document'), h('button.btn.big.inline.ghost', { type: 'button', onclick: () => file.click() }, icon('open', 18), ' Open a file'), host.driveButton()), drop));
  root.replaceChildren(hero, h('main.wrap.homemain', h('section', h('div.sechead', h('h2', 'Your documents'), search), docsBox), h('section', h('div.sechead', h('h2', 'Start from a template')), tabs, tplBox)), file);
  drawTpl(); drawDocs();
  return { refresh: async () => { docs.splice(0, docs.length, ...(await listDocs())); drawDocs(); } };
}

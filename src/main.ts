import './handoff';
import './fonts';
import './base.css';
import './style.css';
import { MAKER, MEE_APPS } from './apps';
import { h, svgIcon, toast } from './ui/dom';
import { accountButton } from './account/ui';
import { getState, subscribe } from './account/account';
import { at, ctxMenu, fieldMenu, SEP, type Item, icon, modal } from './editor/ui';
import { renderHome } from './home';
import { mountEditor } from './editor/editor';
import { delDoc, getDoc, listDocs, newDoc, putDoc, uid, type DocRec } from './store';
import { importFile, IMPORT_ACCEPT } from './importers';
import { TEMPLATES, type Template } from './templates';
import { connectDrive, deleteRemote, disconnectDrive, driveInfo, driveReady, onDrive, onPulled, pullAll, pushDirty, pushOne } from './drive';
import { debounce } from './editor/ui';
import LEGAL from './legal.json';

const app = document.getElementById('app')!;
const root = h('div', { id: 'view' });
let live: { destroy(keep?: boolean): void; reload(d: DocRec): void } | null = null;

// ---------- theme: follows the device until a choice is made ----------
const KEY = 'meedoc.theme';
const themeBtn = h('button.ib.themebtn', { type: 'button', onclick: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') });
function setTheme(t: string, saveIt = true) { document.documentElement.dataset.theme = t; if (saveIt) localStorage.setItem(KEY, t); themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'); themeBtn.title = themeBtn.getAttribute('aria-label')!; themeBtn.replaceChildren(icon(t === 'dark' ? 'sun' : 'moon', 20)); }
setTheme(localStorage.getItem(KEY) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'), false);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => { if (!localStorage.getItem(KEY)) setTheme(e.matches ? 'dark' : 'light', false); });

const acct = accountButton();
const author = () => getState().user?.name || 'You';

// ---------- Drive ----------
onPulled((id) => { if (location.hash === `#/d/${id}`) void getDoc(id).then((d) => { if (d) live?.reload(d); }); else void homeRefresh?.(); });
const syncSoon = debounce(() => { void pushDirty(); }, 4000);
async function driveConnect() {
  const s = driveInfo().status;
  if (s === 'ready' || s === 'syncing') {
    modal('Google Drive backup', h('div', h('p', 'Your documents are saved as .meedoc files in your Google Drive and kept level on every device automatically.'), h('p.hint', 'There is nothing to reconnect. If you go offline, MeeDoc keeps trying and catches up by itself.')), [{ label: 'Stop backup', run: () => { disconnectDrive(); toast('Drive backup is off. Your documents stay on this device.'); } }, { label: 'Sync now', primary: true, run: () => { void sync(true); } }]);
    return;
  }
  const err = await connectDrive();
  if (err) { toast(err, 'err'); return; }
  await sync(true);
}
async function sync(say: boolean) {
  try { const r = await pullAll(); await pushDirty(); if (say) toast(r.added || r.updated || r.conflicts ? `Drive: ${r.added} new, ${r.updated} updated${r.conflicts ? `, ${r.conflicts} kept as copies` : ''}.` : 'Drive is up to date.'); await homeRefresh?.(); } catch (e) { if (say) toast((e as Error).message, 'err'); }
}
const driveBtn = () => { const b = h('button.btn.big.inline.ghost', { type: 'button', onclick: () => void driveConnect() }); const p = () => { const s = driveInfo().status; b.replaceChildren(icon('cloud', 18), ' ', s === 'off' ? 'Back up to Google Drive' : s === 'expired' ? 'Reconnect Drive' : s === 'syncing' ? 'Syncing...' : s === 'error' ? 'Drive problem, tap to retry' : 'Drive backup on'); }; p(); onDrive(p); return b; };
subscribe((st) => { if (!st.user && !st.banned) return; });

// ---------- documents ----------
async function save(d: DocRec) {
  const old = await getDoc(d.id); if (old) { d.driveId = old.driveId ?? d.driveId; d.driveAt = old.driveAt ?? d.driveAt; } // the open editor does not know about Drive saves made meanwhile
  await putDoc(d); if (driveReady()) syncSoon(); }
async function createFrom(t: Template) { const d = newDoc(t.name === 'Blank document' ? 'Untitled document' : t.name, t.html, t.page); await putDoc(d); open(d.id); }
async function importFiles(files: File[]) {
  let last: DocRec | null = null;
  for (const f of files) { try { const d = await importFile(f); await putDoc(d); last = d; } catch (e) { toast(`${f.name}: ${(e as Error).message || 'could not be opened.'}`, 'err'); } }
  if (last) { toast(files.length > 1 ? `Opened ${files.length} files.` : `Opened ${last.title}.`); open(last.id); }
}
const open = (id: string) => { location.hash = `#/d/${id}`; };
const homeHost = { open, create: (t: Template) => void createFrom(t), importFiles: (f: File[]) => void importFiles(f), driveButton: driveBtn,
  async remove(id: string) { const d = await getDoc(id); if (d?.driveId && driveReady()) await deleteRemote(d.driveId); await delDoc(id); },
  async rename(id: string, name: string) { const d = await getDoc(id); if (d) { d.title = name; d.updated = Date.now(); d.dirty = true; await save(d); } },
  async star(id: string) { const d = await getDoc(id); if (d) { d.star = !d.star; await putDoc(d); } },
  async duplicate(id: string) { const d = await getDoc(id); if (d) { await putDoc({ ...d, id: uid(), driveId: undefined, driveAt: undefined, title: d.title + ' (copy)', created: Date.now(), updated: Date.now(), dirty: true, star: false }); } } };
let homeRefresh: (() => Promise<void>) | null = null;

const logo = () => h('a.logo', { href: '/', 'aria-label': 'MeeDoc home', onclick: (e: MouseEvent) => { if (location.pathname === '/' && !location.hash) { e.preventDefault(); } else if (location.pathname === '/') { e.preventDefault(); location.hash = ''; history.replaceState(null, '', '/'); void route(); } } }, h('img', { src: '/logo.svg', alt: '', width: 32, height: 32 }), h('span', 'MeeDoc'));
const header = () => h('header.top', h('div.wrap.bar', logo(), h('span.sp'), h('a.navlink', { href: '/#templates', onclick: (e: Event) => { e.preventDefault(); location.hash = ''; void route().then(() => document.querySelector('.tplgrid')?.scrollIntoView({ behavior: 'smooth' })); } }, 'Templates'), acct, themeBtn));
const footer = () => h('footer.foot', h('div.wrap',
  h('div.foothead', h('div', h('div.footbrand', h('img', { src: '/logo.svg', alt: '', width: 22, height: 22 }), 'MeeDoc'), h('p', 'Works inside your browser. Your documents stay on your device, with an optional private copy in your own Google Drive. No watermarks, no limits.')),
    h('nav.footapps', { 'aria-label': 'MeeBuilds Applications' }, ...MEE_APPS.map((a) => h('a', { href: a.url, target: a.id === 'meedoc' ? undefined : '_blank', rel: 'noopener', title: a.name }, h('span', a.name, a.id === 'meedoc' ? h('em', 'you are here') : null), h('small', a.blurb))))),
  h('p.footfine', h('a', { href: '/privacy' }, 'Privacy Policy'), ' \u00b7 ', h('a', { href: '/terms' }, 'Terms and Conditions'), ' \u00b7 Developed by ', h('a', { href: MAKER.url, target: '_blank', rel: 'noopener' }, MAKER.name), ` \u00b7 \u00a9 ${new Date().getFullYear()} \u00b7 MeeDoc is a MeeBuilds Application`)));

function legalPage(kind: 'privacy' | 'terms') {
  const L = LEGAL[kind]; document.title = `${L.title} | MeeDoc`;
  return h('main.wrap.legal', h('a.back', { href: '/' }, icon('chevron', 14), ' Back'), h('h1', L.title), h('p.muted', `Last updated ${L.updated}`), ...L.sections.flatMap(([t, ps]) => [h('h2', t as string), ...(ps as string[]).map((p) => h('p', p))]));
}

let routeNo = 0; // hashchange and popstate both fire for one click; only the newest call may open an editor
async function route() {
  const no = ++routeNo;
  live?.destroy(); live = null; homeRefresh = null;
  const m = /^#\/d\/([\w-]+)/.exec(location.hash);
  if (m) {
    const doc = await getDoc(m[1]!); if (no !== routeNo) return;
    if (!doc) { toast('That document was not found on this device.', 'err'); location.hash = ''; return; }
    document.body.classList.add('inedit');
    const view = h('div', { id: 'edroot' }); app.replaceChildren(view);
    live = mountEditor(view, { doc, author: author(), save, saveDrive: () => { if (driveReady()) syncSoon(); void pushOne(doc.id); }, driveConnect: () => void driveConnect(),
      goHome: () => { location.hash = ''; }, newDoc: () => void createFrom(TEMPLATES[0]!), openHtml: async (t, html, page) => { const d = newDoc(t, html, page); await putDoc(d); open(d.id); }, openFile: () => picker.click(), duplicate: async () => { await homeHost.duplicate(doc.id); location.hash = ''; toast('Copy made.'); },
      remove: () => modal('Delete this document?', h('p', `"${doc.title}" is removed from this device and from Drive. This cannot be undone.`), [{ label: 'Cancel' }, { label: 'Delete', primary: true, run: () => void homeHost.remove(doc.id).then(() => { live?.destroy(false); live = null; location.hash = ''; }) }]), topRight: [acct, themeBtn], theme: () => themeBtn.click() });
    return;
  }
  document.body.classList.remove('inedit'); document.title = 'MeeDoc, free document editor';
  if (location.pathname === '/privacy' || location.pathname === '/terms') { app.replaceChildren(header(), legalPage(location.pathname.slice(1) as 'privacy'), footer()); return; }
  app.replaceChildren(header(), root, footer());
  const home = await renderHome(root, homeHost); homeRefresh = home.refresh;
  if (driveReady()) void sync(false);
}
const picker = h('input', { type: 'file', accept: IMPORT_ACCEPT, multiple: true, hidden: true, onchange: () => { if (picker.files?.length) void importFiles(Array.from(picker.files)); picker.value = ''; } }) as HTMLInputElement;
document.body.append(picker);
addEventListener('hashchange', () => void route());
addEventListener('popstate', () => void route());
// double-clicking a .meedoc or .docx file opens it here when MeeDoc is installed as an app
(window as unknown as { launchQueue?: { setConsumer(f: (p: { files: { getFile(): Promise<File> }[] }) => void): void } }).launchQueue?.setConsumer(async (p) => { const fs = await Promise.all(p.files.map((x) => x.getFile())); if (fs.length) void importFiles(fs); });
// drop a file anywhere on the home page
addEventListener('dragover', (e) => { if (!document.body.classList.contains('inedit')) e.preventDefault(); });
addEventListener('drop', (e) => { if (document.body.classList.contains('inedit') || !e.dataTransfer?.files.length) return; e.preventDefault(); void importFiles(Array.from(e.dataTransfer.files)); });

// right click: MeeDoc's own menu everywhere. The editor and the document cards show theirs first; a long press on a phone keeps the phone's text handles.
document.addEventListener('contextmenu', (e) => {
  if (e.defaultPrevented) return; const t = e.target as HTMLElement, box = t.closest<HTMLInputElement>('input,textarea'), typing = !!box && !/^(button|checkbox|radio|range|color|file)$/.test(box.type), text = getSelection()?.toString() ?? '';
  if ((e as PointerEvent).pointerType === 'touch' && (typing || text)) return;
  e.preventDefault(); if (typing) { ctxMenu(at(e), fieldMenu(box)); return; }
  const a = t.closest<HTMLAnchorElement>('a[href]'), copy = (v: string, say: string) => () => { navigator.clipboard.writeText(v).then(() => toast(say), () => toast('Your browser blocked copying.', 'err')); }, items: Item[] = [];
  if (text) items.push({ label: 'Copy', icon: 'copy', hint: 'Ctrl C', run: copy(text, 'Copied.') }, SEP);
  if (a) items.push({ label: 'Open', icon: 'open', run: () => a.click() }, { label: 'Open in a new tab', icon: 'web', run: () => { window.open(a.href, '_blank', 'noopener'); } }, { label: 'Copy link address', icon: 'link', run: copy(a.href, 'Link copied.') });
  else if (!t.closest('.dlg,.pop,#edroot')) items.push({ label: 'New blank document', icon: 'plus', run: () => void createFrom(TEMPLATES[0]!) }, { label: 'Open a file...', icon: 'open', run: () => picker.click() }, SEP, { label: document.documentElement.dataset.theme === 'dark' ? 'Light colours' : 'Dark colours', icon: 'palette', run: () => themeBtn.click() });
  ctxMenu(at(e), items);
});

void listDocs; void svgIcon;
route().finally(() => { const s = document.getElementById('splash'); const seen = sessionStorage.getItem('mw.splash'); sessionStorage.setItem('mw.splash', '1'); setTimeout(() => { s?.classList.add('gone'); setTimeout(() => s?.remove(), 600); }, seen ? 0 : 900); });
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((r) => setTimeout(() => r.active?.postMessage([...document.querySelectorAll<HTMLScriptElement>('script[src]')].map((x) => new URL(x.src).pathname).concat(performance.getEntriesByType('resource').map((x) => new URL(x.name)).filter((u) => u.origin === location.origin).map((u) => u.pathname))), 4000)).catch(() => undefined);

import './handoff';
import '@fontsource-variable/inter';
import '@fontsource/carlito/400.css'; import '@fontsource/carlito/700.css'; import '@fontsource/carlito/400-italic.css'; import '@fontsource/carlito/700-italic.css';
import '@fontsource/caladea/400.css'; import '@fontsource/caladea/700.css'; import '@fontsource/caladea/400-italic.css';
import '@fontsource/tinos/400.css'; import '@fontsource/tinos/700.css'; import '@fontsource/tinos/400-italic.css';
import '@fontsource/arimo/400.css'; import '@fontsource/arimo/700.css'; import '@fontsource/arimo/400-italic.css';
import '@fontsource/cousine/400.css'; import '@fontsource/cousine/700.css';
import '@fontsource/lora/400.css'; import '@fontsource/lora/700.css'; import '@fontsource/merriweather/400.css'; import '@fontsource/merriweather/700.css';
import '@fontsource/playfair-display/400.css'; import '@fontsource/playfair-display/700.css'; import '@fontsource/poppins/400.css'; import '@fontsource/poppins/700.css';
import '@fontsource/montserrat/400.css'; import '@fontsource/montserrat/700.css'; import '@fontsource/nunito/400.css'; import '@fontsource/nunito/700.css';
import '@fontsource/open-sans/400.css'; import '@fontsource/open-sans/700.css'; import '@fontsource/roboto/400.css'; import '@fontsource/roboto/700.css';
import '@fontsource/noto-sans-devanagari/400.css'; import '@fontsource/noto-sans-devanagari/700.css';
import './base.css';
import './style.css';
import { MAKER, MEE_APPS } from './apps';
import { h, svgIcon, toast } from './ui/dom';
import { accountButton } from './account/ui';
import { getState, subscribe } from './account/account';
import { icon, modal } from './editor/ui';
import { renderHome } from './home';
import { mountEditor } from './editor/editor';
import { delDoc, getDoc, listDocs, newDoc, putDoc, uid, type DocRec } from './store';
import { importFile, IMPORT_ACCEPT } from './importers';
import { TEMPLATES, type Template } from './templates';
import { connectDrive, deleteRemote, disconnectDrive, driveInfo, driveReady, onDrive, pullAll, pushDirty, pushOne } from './drive';
import { debounce } from './editor/ui';
import LEGAL from './legal.json';

const app = document.getElementById('app')!;
const root = h('div', { id: 'view' });
let live: { destroy(): void } | null = null;

// ---------- theme: follows the device until a choice is made ----------
const KEY = 'meeword.theme';
const themeBtn = h('button.ib.themebtn', { type: 'button', onclick: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') });
function setTheme(t: string, saveIt = true) { document.documentElement.dataset.theme = t; if (saveIt) localStorage.setItem(KEY, t); themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'); themeBtn.title = themeBtn.getAttribute('aria-label')!; themeBtn.replaceChildren(icon(t === 'dark' ? 'sun' : 'moon', 20)); }
setTheme(localStorage.getItem(KEY) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'), false);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => { if (!localStorage.getItem(KEY)) setTheme(e.matches ? 'dark' : 'light', false); });

const acct = accountButton();
const author = () => getState().user?.name || 'You';

// ---------- Drive ----------
const syncSoon = debounce(() => { void pushDirty(); }, 4000);
async function driveConnect() {
  const s = driveInfo().status;
  if (s === 'ready' || s === 'syncing') {
    modal('Google Drive backup', h('div', h('p', 'Your documents are backed up to a private MeeWord folder in your Google Drive. Only MeeWord can open that folder. It does not show up in your normal Drive list.'), h('p.hint', 'Drive access lasts about an hour in this browser. After that, one tap on Reconnect keeps it going.')), [{ label: 'Stop backup', run: () => { disconnectDrive(); toast('Drive backup is off. Your documents stay on this device.'); } }, { label: 'Sync now', primary: true, run: () => { void sync(true); } }]);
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
async function save(d: DocRec) { await putDoc(d); if (driveReady()) syncSoon(); }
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

const logo = () => h('a.logo', { href: '/', 'aria-label': 'MeeWord home', onclick: (e: MouseEvent) => { if (location.pathname === '/' && !location.hash) { e.preventDefault(); } else if (location.pathname === '/') { e.preventDefault(); location.hash = ''; history.replaceState(null, '', '/'); void route(); } } }, h('img', { src: '/logo.svg', alt: '', width: 32, height: 32 }), h('span', 'MeeWord'));
const header = () => h('header.top', h('div.wrap.bar', logo(), h('span.sp'), h('a.navlink', { href: '/#templates', onclick: (e: Event) => { e.preventDefault(); location.hash = ''; void route().then(() => document.querySelector('.tplgrid')?.scrollIntoView({ behavior: 'smooth' })); } }, 'Templates'), acct, themeBtn));
const footer = () => h('footer.foot', h('div.wrap',
  h('div.foothead', h('div', h('div.footbrand', h('img', { src: '/logo.svg', alt: '', width: 22, height: 22 }), 'MeeWord'), h('p', 'Works inside your browser. Your documents stay on your device, with an optional private copy in your own Google Drive. No watermarks, no limits.')),
    h('nav.footapps', { 'aria-label': 'MeeBuilds Applications' }, ...MEE_APPS.map((a) => h('a', { href: a.url, target: a.id === 'meeword' ? undefined : '_blank', rel: 'noopener', title: a.name }, h('span', a.name, a.id === 'meeword' ? h('em', 'you are here') : null), h('small', a.blurb))))),
  h('p.footfine', h('a', { href: '/privacy' }, 'Privacy Policy'), ' \u00b7 ', h('a', { href: '/terms' }, 'Terms and Conditions'), ' \u00b7 Developed by ', h('a', { href: MAKER.url, target: '_blank', rel: 'noopener' }, MAKER.name), ` \u00b7 \u00a9 ${new Date().getFullYear()} \u00b7 MeeWord is a MeeBuilds Application`)));

function legalPage(kind: 'privacy' | 'terms') {
  const L = LEGAL[kind]; document.title = `${L.title} | MeeWord`;
  return h('main.wrap.legal', h('a.back', { href: '/' }, icon('chevron', 14), ' Back'), h('h1', L.title), h('p.muted', `Last updated ${L.updated}`), ...L.sections.flatMap(([t, ps]) => [h('h2', t as string), ...(ps as string[]).map((p) => h('p', p))]));
}

async function route() {
  live?.destroy(); live = null; homeRefresh = null;
  const m = /^#\/d\/([\w-]+)/.exec(location.hash);
  if (m) {
    const doc = await getDoc(m[1]!);
    if (!doc) { toast('That document was not found on this device.', 'err'); location.hash = ''; return; }
    document.body.classList.add('inedit');
    const view = h('div', { id: 'edroot' }); app.replaceChildren(view);
    live = mountEditor(view, { doc, author: author(), save, saveDrive: () => { if (driveReady()) syncSoon(); void pushOne(doc.id); }, driveConnect: () => void driveConnect(),
      goHome: () => { location.hash = ''; }, newDoc: () => void createFrom(TEMPLATES[0]!), openFile: () => picker.click(), duplicate: async () => { await homeHost.duplicate(doc.id); location.hash = ''; toast('Copy made.'); },
      remove: () => { if (confirm(`Delete "${doc.title}"? This cannot be undone.`)) void homeHost.remove(doc.id).then(() => { live?.destroy(); live = null; location.hash = ''; }); }, topRight: [acct, themeBtn] });
    return;
  }
  document.body.classList.remove('inedit'); document.title = 'MeeWord, free document editor';
  if (location.pathname === '/privacy' || location.pathname === '/terms') { app.replaceChildren(header(), legalPage(location.pathname.slice(1) as 'privacy'), footer()); return; }
  app.replaceChildren(header(), root, footer());
  const home = await renderHome(root, homeHost); homeRefresh = home.refresh;
  if (driveReady()) void sync(false);
}
const picker = h('input', { type: 'file', accept: IMPORT_ACCEPT, multiple: true, hidden: true, onchange: () => { if (picker.files?.length) void importFiles(Array.from(picker.files)); picker.value = ''; } }) as HTMLInputElement;
document.body.append(picker);
addEventListener('hashchange', () => void route());
addEventListener('popstate', () => void route());
// double-clicking a .meeword or .docx file opens it here when MeeWord is installed as an app
(window as unknown as { launchQueue?: { setConsumer(f: (p: { files: { getFile(): Promise<File> }[] }) => void): void } }).launchQueue?.setConsumer(async (p) => { const fs = await Promise.all(p.files.map((x) => x.getFile())); if (fs.length) void importFiles(fs); });
// drop a file anywhere on the home page
addEventListener('dragover', (e) => { if (!document.body.classList.contains('inedit')) e.preventDefault(); });
addEventListener('drop', (e) => { if (document.body.classList.contains('inedit') || !e.dataTransfer?.files.length) return; e.preventDefault(); void importFiles(Array.from(e.dataTransfer.files)); });

void listDocs; void svgIcon;
route().finally(() => { const s = document.getElementById('splash'); const seen = sessionStorage.getItem('mw.splash'); sessionStorage.setItem('mw.splash', '1'); setTimeout(() => { s?.classList.add('gone'); setTimeout(() => s?.remove(), 600); }, seen ? 0 : 900); });
if ('serviceWorker' in navigator && location.protocol === 'https:') { /* installable without offline cache for now */ }

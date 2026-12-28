// Google Drive backup. Files are "<title>.meedoc" tagged appProperties app=meedoc, and MeeDoc only lists files with that tag.
// Access is the narrow drive.file permission the MeeBuilds server holds once for the whole account (so no popup, and the
// token renews itself). Sync runs by itself: every 20 s, when the tab comes back and when the network returns, and keeps trying.
import { MEEFORMS_API, getState, idToken } from './account/account';
import { openDoc, sealDoc } from './meedocfile';
import { getDoc, listDocs, putDoc, newDoc, type DocRec } from './store';

const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const KEEP = 'meedoc.drive';
export type DriveStatus = 'off' | 'ready' | 'syncing' | 'expired' | 'error';
let status: DriveStatus = localStorage.getItem(KEEP) ? 'expired' : 'off', note = '';
const subs = new Set<() => void>();
const set = (s: DriveStatus, n = '') => { status = s; note = n; subs.forEach((f) => f()); };
export const driveInfo = () => ({ status, note });
export const onDrive = (f: () => void) => { subs.add(f); return () => subs.delete(f); };

let tok: { t: string; exp: number } | null = null;
const live = () => (tok && tok.exp > Date.now() + 30_000 ? tok.t : null);
async function post(path: string, body: unknown) {
  const r = await fetch(`${MEEFORMS_API}/api/meegroup/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit' });
  return { ok: r.ok, status: r.status, j: (await r.json().catch(() => ({}))) as { token?: string; expiresIn?: number; needsLink?: boolean; url?: string; error?: string } };
}
class NeedsLink extends Error { constructor(public url: string) { super('Drive needs to be allowed once.'); } }
async function token(force = false): Promise<string> {
  const l = live(); if (!force && l) return l;
  const id = getState().user ? await idToken() : null; if (!id) throw new Error('Sign in to MeeBuilds to use Drive.');
  let r; try { r = await post('drive-token', { idToken: id }); } catch { throw new Error("Couldn't reach MeeBuilds. Retrying."); }
  if (r.ok && r.j.token) { tok = { t: r.j.token, exp: Date.now() + Math.min(r.j.expiresIn ?? 3000, 3000) * 1000 }; return tok.t; }
  if (r.status === 409 || r.j.needsLink) {
    const ret = location.href.split('#')[0]!;
    const k = await post('drive-link', { idToken: id, ret }).catch(() => null);
    if (k?.ok && k.j.url && /^https:\/\//i.test(k.j.url)) throw new NeedsLink(k.j.url);
  }
  throw new Error(r.j.error || `MeeBuilds could not reach Google Drive (error ${r.status}).`);
}
/** Turns Drive on. Returns a message when something needs the person; sends them to Google once if Drive was never allowed. */
export async function connectDrive(): Promise<string | null> {
  try { await token(true); localStorage.setItem(KEEP, '1'); set('ready'); startAuto(); return null; }
  catch (e) { if (e instanceof NeedsLink) { location.assign(e.url); return null; } return (e as Error).message; }
}
export function disconnectDrive() { tok = null; localStorage.removeItem(KEEP); set('off'); }

async function call(path: string, init: RequestInit = {}, upload = false, retry = true): Promise<Response> {
  let t: string; try { t = await token(); } catch (e) { set('expired', (e as Error).message); throw e; }
  const r = await fetch((upload ? UP : API) + path, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${t}` } });
  if (r.status === 401 && retry) { tok = null; return call(path, init, upload, false); }
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j as { error?: { message?: string } }).error?.message ?? `Drive error ${r.status}`); }
  return r;
}
type Remote = { id: string; name: string; modifiedTime: string; appProperties?: { docId?: string } };
export async function listRemote(): Promise<Remote[]> {
  const out: Remote[] = []; let page = '';
  do { const r = await call(`/files?q=${encodeURIComponent("appProperties has { key='app' and value='meedoc' } and trashed=false")}&pageSize=200&fields=nextPageToken,files(id,name,modifiedTime,appProperties)${page ? '&pageToken=' + page : ''}`); const j = await r.json() as { files: Remote[]; nextPageToken?: string }; out.push(...j.files); page = j.nextPageToken ?? ''; } while (page);
  return out;
}
const multipart = (meta: object, body: Uint8Array, b: string) => new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/octet-stream\r\n\r\n`, body as BlobPart, `\r\n--${b}--`]);
/** Saves one document to Drive (creates the file the first time). Returns the Drive file id. */
export async function pushDoc(d: DocRec, fresh = false): Promise<DocRec> {
  if (fresh) d = { ...d, driveId: undefined };
  set('syncing');
  try {
    const meta: Record<string, unknown> = { name: `${d.title.replace(/[\\/]/g, '-').slice(0, 100)}.meedoc`, mimeType: 'application/octet-stream', appProperties: { app: 'meedoc', docId: d.id } };
    const b = 'mw' + Math.random().toString(36).slice(2), body = multipart(meta, await sealDoc(d), b);
    const r = await call(d.driveId ? `/files/${d.driveId}?uploadType=multipart&fields=id,modifiedTime` : '/files?uploadType=multipart&fields=id,modifiedTime', { method: d.driveId ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body }, true);
    const j = await r.json() as { id: string; modifiedTime: string };
    const nd = { ...d, driveId: j.id, driveAt: Date.parse(j.modifiedTime), dirty: false };
    set('ready'); return nd;
  } catch (e) {
    // an id from the old hidden-folder backup can't be opened with the new permission: save it again as a new file
    if (!fresh && d.driveId && /not found/i.test((e as Error).message)) return pushDoc(d, true);
    if (status !== 'expired') set('error', (e as Error).message); throw e;
  }
}
export async function deleteRemote(id: string) { try { await call(`/files/${id}`, { method: 'DELETE' }); } catch { /* already gone or no access */ } }

/** Brings Drive and this browser level. Newer wins; if both changed, the Drive copy is kept as a second document. */
async function pull(): Promise<{ added: number; updated: number; conflicts: number }> {
  set('syncing'); const res = { added: 0, updated: 0, conflicts: 0 };
  try {
    const remote = await listRemote(); const local = await listDocs();
    for (const f of remote) {
      const l = local.find((x) => x.driveId === f.id) ?? local.find((x) => x.id === f.appProperties?.docId);
      const at = Date.parse(f.modifiedTime);
      if (l && l.driveId === f.id && (l.driveAt ?? 0) >= at - 1500) continue;
      const bytes = new Uint8Array(await (await call(`/files/${f.id}?alt=media`)).arrayBuffer());
      let rd: DocRec; try { rd = await openDoc(bytes); } catch { continue; }
      if (!l) { await putDoc({ ...rd, id: f.appProperties?.docId || rd.id, driveId: f.id, driveAt: at, dirty: false }); res.added++; }
      else if (!l.dirty) { await putDoc({ ...rd, id: l.id, driveId: f.id, driveAt: at, dirty: false, star: l.star, suggest: l.suggest }); pulled(l.id); res.updated++; }
      else { const c = newDoc(`${rd.title} (Drive copy)`, rd.html, rd.page); await putDoc({ ...c, comments: rd.comments, words: rd.words }); await putDoc({ ...l, driveId: f.id, driveAt: at }); res.conflicts++; }
    }
    set('ready'); return res;
  } catch (e) { if (status !== 'expired') set('error', (e as Error).message); throw e; }
}
// One Drive job at a time: two saves of a new document at once would make two files.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f, f); queue = p.catch(() => undefined); return p; };
let pulled: (id: string) => void = () => undefined;
/** Tells the editor when a document it may have open was updated from another device. */
export const onPulled = (f: (id: string) => void) => { pulled = f; };
async function pushFresh(id: string) {
  let d = await getDoc(id); if (!d) return;
  if (d.driveId) { // another device may have saved since: bring that in first, so nothing is overwritten
    const m = await call(`/files/${d.driveId}?fields=modifiedTime,trashed`).then((r) => r.json() as Promise<{ modifiedTime?: string }>).catch(() => null);
    if (m?.modifiedTime && Date.parse(m.modifiedTime) > (d.driveAt ?? 0) + 1500) { await pull(); d = (await getDoc(id)) ?? d; if (!d.dirty) return; }
  }
  const nd = await pushDoc(d), cur = await getDoc(id);
  if (cur) await putDoc({ ...cur, driveId: nd.driveId, driveAt: nd.driveAt, dirty: cur.updated > d.updated });
}
/** Pushes every document that changed here since its last Drive save. */
export const pushDirty = () => inTurn(async () => { for (const d of await listDocs()) if (d.dirty || !d.driveId) { try { await pushFresh(d.id); } catch { return; } } });
export const pushOne = (id: string) => inTurn(async () => { if (driveReady()) try { await pushFresh(id); } catch { /* shown in the status chip */ } });
export const pullAll = () => inTurn(pull);
export const driveGet = (path: string) => call(path);
export const driveReady = () => status === 'ready' || status === 'syncing' || status === 'expired' && !!localStorage.getItem(KEEP);

let autoOn = false, busy = false;
/** Keeps Drive and this browser level without any button: never gives up, picks up again when the tab or network returns. */
async function tick() {
  if (busy || !localStorage.getItem(KEEP) || document.hidden) return;
  busy = true;
  try { await pullAll(); await pushDirty(); } catch { /* status chip shows it; the next tick tries again */ } finally { busy = false; }
}
export function startAuto() {
  if (autoOn) return; autoOn = true;
  const go = () => { void tick(); };
  setInterval(go, 20_000); addEventListener('online', go); addEventListener('focus', go); document.addEventListener('visibilitychange', go);
  setTimeout(go, 1500);
}
if (localStorage.getItem(KEEP)) startAuto();

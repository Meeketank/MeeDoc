// Google Drive backup in the app's own hidden folder (scope drive.appdata): only MeeWord can see or read these files,
// they do not show up in the person's Drive, and MeeWord can touch nothing else in Drive.
import { firebaseAuth, getState } from './account/account';
import { fromFile, toFile } from './meewordfile';
import { getDoc, listDocs, putDoc, newDoc, type DocRec } from './store';

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const KEEP = 'meeword.drive', TOK = 'meeword.driveToken';
export type DriveStatus = 'off' | 'ready' | 'syncing' | 'expired' | 'error';
let status: DriveStatus = localStorage.getItem(KEEP) ? 'expired' : 'off', note = '';
const subs = new Set<() => void>();
const set = (s: DriveStatus, n = '') => { status = s; note = n; subs.forEach((f) => f()); };
export const driveInfo = () => ({ status, note });
export const onDrive = (f: () => void) => { subs.add(f); return () => subs.delete(f); };

let token: { t: string; exp: number } | null = (() => { try { const j = JSON.parse(sessionStorage.getItem(TOK) ?? 'null'); return j && j.exp > Date.now() ? j : null; } catch { return null; } })();
if (token) status = 'ready';
const live = () => (token && token.exp > Date.now() + 30_000 ? token.t : null);

export async function connectDrive(): Promise<string | null> {
  try {
    const { auth, A } = await firebaseAuth();
    const prov = new A.GoogleAuthProvider(); prov.addScope(SCOPE); prov.setCustomParameters({ prompt: 'select_account', ...(getState().user?.email ? { login_hint: getState().user!.email } : {}) });
    const r = auth.currentUser ? await A.reauthenticateWithPopup(auth.currentUser, prov).catch(async (e: { code?: string }) => { if (e?.code === 'auth/user-mismatch') throw e; return A.signInWithPopup(auth, prov); }) : await A.signInWithPopup(auth, prov);
    const t = A.GoogleAuthProvider.credentialFromResult(r)?.accessToken;
    if (!t) return 'Google did not allow access to the MeeWord folder in Drive. Try again and tick the Drive permission.';
    token = { t, exp: Date.now() + 55 * 60_000 }; sessionStorage.setItem(TOK, JSON.stringify(token)); localStorage.setItem(KEEP, '1');
    set('ready'); return null;
  } catch (e) {
    const c = (e as { code?: string })?.code ?? '';
    if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return null;
    return c === 'auth/popup-blocked' ? 'Your browser blocked the Google window. Allow pop-ups and try again.' : c === 'auth/user-mismatch' ? 'Choose the same Google account you are signed in with.' : ((e as Error).message || 'Could not connect to Drive.');
  }
}
export function disconnectDrive() { token = null; sessionStorage.removeItem(TOK); localStorage.removeItem(KEEP); set('off'); }

async function call(path: string, init: RequestInit = {}, upload = false): Promise<Response> {
  const t = live(); if (!t) { set('expired'); throw new Error('Drive needs you to reconnect.'); }
  const r = await fetch((upload ? UP : API) + path, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${t}` } });
  if (r.status === 401) { token = null; sessionStorage.removeItem(TOK); set('expired'); throw new Error('Drive needs you to reconnect.'); }
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j as { error?: { message?: string } }).error?.message ?? `Drive error ${r.status}`); }
  return r;
}
type Remote = { id: string; name: string; modifiedTime: string; appProperties?: { docId?: string } };
export async function listRemote(): Promise<Remote[]> {
  const out: Remote[] = []; let page = '';
  do { const r = await call(`/files?spaces=appDataFolder&pageSize=200&fields=nextPageToken,files(id,name,modifiedTime,appProperties)${page ? '&pageToken=' + page : ''}`); const j = await r.json() as { files: Remote[]; nextPageToken?: string }; out.push(...j.files); page = j.nextPageToken ?? ''; } while (page);
  return out;
}
const multipart = (meta: object, body: string, b: string) => `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
/** Saves one document to Drive (creates the file the first time). Returns the Drive file id. */
export async function pushDoc(d: DocRec): Promise<DocRec> {
  set('syncing');
  try {
    const meta: Record<string, unknown> = { name: `${d.title.replace(/[\\/]/g, '-').slice(0, 100)}.meeword`, mimeType: 'application/json', appProperties: { docId: d.id } };
    if (!d.driveId) meta.parents = ['appDataFolder'];
    const b = 'mw' + Math.random().toString(36).slice(2), body = multipart(meta, toFile(d), b);
    const r = await call(d.driveId ? `/files/${d.driveId}?uploadType=multipart&fields=id,modifiedTime` : '/files?uploadType=multipart&fields=id,modifiedTime', { method: d.driveId ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body }, true);
    const j = await r.json() as { id: string; modifiedTime: string };
    const nd = { ...d, driveId: j.id, driveAt: Date.parse(j.modifiedTime), dirty: false };
    set('ready'); return nd;
  } catch (e) { if (status !== 'expired') set('error', (e as Error).message); throw e; }
}
export async function deleteRemote(id: string) { try { await call(`/files/${id}`, { method: 'DELETE' }); } catch { /* already gone or no access */ } }

/** Brings Drive and this browser level. Newer wins; if both changed, the Drive copy is kept as a second document. */
export async function pullAll(): Promise<{ added: number; updated: number; conflicts: number }> {
  set('syncing'); const res = { added: 0, updated: 0, conflicts: 0 };
  try {
    const remote = await listRemote(); const local = await listDocs();
    for (const f of remote) {
      const l = local.find((x) => x.driveId === f.id) ?? local.find((x) => x.id === f.appProperties?.docId);
      const at = Date.parse(f.modifiedTime);
      if (l && l.driveId === f.id && (l.driveAt ?? 0) >= at - 1500) continue;
      const text = await (await call(`/files/${f.id}?alt=media`)).text();
      let rd: DocRec; try { rd = fromFile(text); } catch { continue; }
      if (!l) { await putDoc({ ...rd, id: f.appProperties?.docId || rd.id, driveId: f.id, driveAt: at, dirty: false }); res.added++; }
      else if (!l.dirty) { await putDoc({ ...rd, id: l.id, driveId: f.id, driveAt: at, dirty: false, star: l.star }); res.updated++; }
      else { const c = newDoc(`${rd.title} (Drive copy)`, rd.html, rd.page); await putDoc({ ...c, comments: rd.comments, words: rd.words }); await putDoc({ ...l, driveId: f.id, driveAt: at }); res.conflicts++; }
    }
    set('ready'); return res;
  } catch (e) { if (status !== 'expired') set('error', (e as Error).message); throw e; }
}
/** Pushes every document that changed here since its last Drive save. */
export async function pushDirty() { for (const d of await listDocs()) if (d.dirty || !d.driveId) { try { await putDoc(await pushDoc(d)); } catch { return; } } }
export async function pushOne(id: string) { const d = await getDoc(id); if (d && live()) try { const nd = await pushDoc(d); const cur = await getDoc(id); await putDoc({ ...(cur ?? nd), driveId: nd.driveId, driveAt: nd.driveAt, dirty: cur && cur.updated > d.updated ? true : false }); } catch { /* shown in the status chip */ } }
export const driveReady = () => !!live();

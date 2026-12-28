// Documents live in this browser's IndexedDB. Google Drive (optional) keeps a tagged copy of each document.
import { DEFAULT_PAGE, type PageSetup } from './io/page';
export type Comment = { id: string; text: string; by: string; at: number; resolved?: boolean; replies?: { text: string; by: string; at: number }[]; quote?: string };
export type DocRec = { id: string; title: string; html: string; page: PageSetup; comments: Comment[]; created: number; updated: number; driveId?: string; driveAt?: number; dirty?: boolean; star?: boolean; words: number; suggest?: boolean; merge?: { cols: string[]; rows: string[][] } };
export type Version = { id: string; docId: string; at: number; label: string; html: string; words: number };

let dbp: Promise<IDBDatabase> | null = null;
const db = () => dbp ??= new Promise((res, rej) => {
  const r = indexedDB.open('meedoc', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('docs', { keyPath: 'id' }); const v = d.createObjectStore('versions', { keyPath: 'id' }); v.createIndex('doc', 'docId'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async <T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const d = await db(); return new Promise((res, rej) => { const q = f(d.transaction(store, mode).objectStore(store)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };

export const uid = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
export const countWords = (text: string) => (text.trim().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
export const newDoc = (title = 'Untitled document', html = '<p><br></p>', page?: Partial<PageSetup>): DocRec => ({ id: uid(), title, html, page: { ...DEFAULT_PAGE, margin: { ...DEFAULT_PAGE.margin }, ...page }, comments: [], created: Date.now(), updated: Date.now(), words: 0 });
export const listDocs = async () => ((await tx<DocRec[]>('docs', 'readonly', (s) => s.getAll())) ?? []).sort((a, b) => b.updated - a.updated);
export const getDoc = (id: string) => tx<DocRec | undefined>('docs', 'readonly', (s) => s.get(id));
export const putDoc = (d: DocRec) => tx('docs', 'readwrite', (s) => s.put(d));
export const delDoc = async (id: string) => { await tx('docs', 'readwrite', (s) => s.delete(id)); for (const v of await versions(id)) await tx('versions', 'readwrite', (s) => s.delete(v.id)); };
export const versions = async (docId: string) => ((await tx<Version[]>('versions', 'readonly', (s) => s.index('doc').getAll(docId))) ?? []).sort((a, b) => b.at - a.at);
export async function addVersion(d: DocRec, label = '') {
  const all = await versions(d.id);
  if (!label && all[0] && all[0].html === d.html) return;
  await tx('versions', 'readwrite', (s) => s.put({ id: uid(), docId: d.id, at: Date.now(), label, html: d.html, words: d.words } satisfies Version));
  const auto = all.filter((v) => !v.label); // keep the newest 40 automatic snapshots; named ones stay
  for (const v of auto.slice(39)) await tx('versions', 'readwrite', (s) => s.delete(v.id));
}
export const delVersion = (id: string) => tx('versions', 'readwrite', (s) => s.delete(id));

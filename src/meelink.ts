// The shared MeeBuilds environment: pictures made in other MeeBuilds Applications (MeePic, MeeDraw ...) show up here, and
// "Edit" on one opens the project in its own app. Each app keeps a PNG preview next to its Drive project (appProperties
// kind=preview, app=<id>, src=<project file id>); nothing is stored in Firebase. Needs Drive allowed once (drive.file, shared).
import { h, toast } from './ui/dom';
import { modal } from './editor/ui';
import { driveGet } from './drive';
import { MEE_APPS } from './apps';

export interface Asset { id: string; name: string; app: string; src: string; at: string }
export const meeAppName = (id: string) => MEE_APPS.find((a) => a.id === id)?.name ?? id;
export const sourceUrl = (app: string, src: string) => `${MEE_APPS.find((a) => a.id === app)?.url ?? 'https://meebuilds.meeket.in'}/?open=${encodeURIComponent(src)}`;
const PREVIEW = "appProperties has { key='kind' and value='preview' }";
type F = { id: string; name: string; modifiedTime: string; appProperties?: Record<string, string> };

export async function listAssets(): Promise<Asset[]> {
  const j = await (await driveGet(`/files?q=${encodeURIComponent(`${PREVIEW} and trashed=false`)}&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,modifiedTime,appProperties)`)).json() as { files: F[] };
  return j.files.filter((f) => f.appProperties?.app && f.appProperties.src).map((f) => ({ id: f.id, name: f.name.replace(/\.png$/i, ''), app: f.appProperties!.app!, src: f.appProperties!.src!, at: f.modifiedTime }));
}
const blobOf = async (id: string) => (await driveGet(`/files/${id}?alt=media`)).blob();
export async function latest(app: string, src: string): Promise<Asset | null> {
  const q = encodeURIComponent(`${PREVIEW} and appProperties has { key='app' and value='${app.replace(/[^\w]/g, '')}' } and appProperties has { key='src' and value='${src.replace(/[^\w-]/g, '')}' } and trashed=false`);
  const f = ((await (await driveGet(`/files?q=${q}&orderBy=modifiedTime desc&pageSize=1&fields=files(id,name,modifiedTime)`)).json()) as { files: F[] }).files[0];
  return f ? { id: f.id, name: f.name, app, src, at: f.modifiedTime } : null;
}
export const dataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('That picture could not be read.')); r.readAsDataURL(b); });
const esc = (s: string) => s.replace(/[<>&"]/g, '');
export const imgHtml = (url: string, a: Asset) => `<img src="${url}" alt="${esc(a.name)}" width="480" style="max-width: 100%" data-mee-app="${esc(a.app)}" data-mee-src="${esc(a.src)}" data-mee-at="${esc(a.at)}">`;

/** Insert, From MeeBuilds: everything the other applications saved to this person's Drive. */
export function meeAssets(insertHtml: (html: string) => void) {
  const grid = h('div.mlgrid', h('p.note', 'Looking in your Google Drive...')), chips = h('div.mlchips');
  let all: Asset[] = [], pick = '';
  const close = modal('From your MeeBuilds Applications', h('div', h('p.note', 'Pictures and diagrams you made in MeePic, MeeDraw and the other applications. Click one to add it. Right-click it later to edit it in the app that made it.'), chips, grid), [], { wide: true });
  const paint = () => {
    chips.replaceChildren(...[['', 'All'], ...[...new Set(all.map((a) => a.app))].map((id) => [id, meeAppName(id)] as const)].map(([id, n]) => h('button.chip' + (pick === id ? '.on' : ''), { type: 'button', onclick: () => { pick = id!; paint(); } }, n)));
    const list = all.filter((a) => !pick || a.app === pick);
    grid.replaceChildren(...(list.length ? list.map((a) => {
      const img = h('img', { alt: a.name, loading: 'lazy' }) as HTMLImageElement;
      blobOf(a.id).then((b) => { img.src = URL.createObjectURL(b); }).catch(() => undefined);
      return h('button.mlcard', { type: 'button', onclick: async () => { close(); try { insertHtml(imgHtml(await dataUrl(await blobOf(a.id)), a)); toast(`Added ${a.name} from ${meeAppName(a.app)}.`); } catch (e) { toast((e as Error).message, 'err'); } } }, h('div.mlimg', img), h('b', a.name), h('small', meeAppName(a.app)));
    }) : [h('p.note', 'Nothing here yet. Save a picture to Google Drive in MeePic, or a diagram in MeeDraw, and it appears here by itself.')]));
  };
  listAssets().then((l) => { all = l; paint(); }).catch((e: Error) => { grid.replaceChildren(h('p.note', /link|allow|sign/i.test(e.message) ? 'Sign in and allow Google Drive once (Save to Drive) to see your pictures here.' : e.message)); });
}

/** Replaces a linked picture with the newest preview from its app. Returns true when it changed. */
export async function refreshLinked(img: HTMLImageElement, quiet = false): Promise<boolean> {
  const app = img.dataset.meeApp, src = img.dataset.meeSrc; if (!app || !src) return false;
  try {
    const a = await latest(app, src); if (!a || a.at <= (img.dataset.meeAt ?? '')) { if (!quiet) toast('Already the newest version.'); return false; }
    img.src = await dataUrl(await blobOf(a.id)); img.dataset.meeAt = a.at; toast(`Updated from ${meeAppName(app)}.`); return true;
  } catch (e) { if (!quiet) toast((e as Error).message, 'err'); return false; }
}

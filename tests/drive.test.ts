// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import type { DocRec } from '../src/store';
import { sealText, unsealText } from '../src/meeseal';

const local = new Map<string, DocRec>();
vi.mock('../src/account/account', () => ({ MEEFORMS_API: 'https://api.test', getState: () => ({ user: {} }), idToken: async () => 'id' }));
vi.mock('../src/store', async (orig) => ({ ...(await orig<typeof import('../src/store')>()), getDoc: async (id: string) => { const d = local.get(id); return d && structuredClone(d); }, listDocs: async () => [...local.values()].map((d) => structuredClone(d)), putDoc: async (d: DocRec) => { local.set(d.id, structuredClone(d)); } }));
const files = new Map<string, { body: string; at: number; docId: string }>(); let clock = 1_800_000_000_000;
const stamp = () => new Date(clock += 5000).toISOString();
vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  const j = (o: unknown) => new Response(JSON.stringify(o)); await new Promise((r) => setTimeout(r, 5));
  if (url.includes('drive-token')) return j({ token: 't', expiresIn: 3000 });
  const id = /files\/([^?/]+)/.exec(url)?.[1], m = init.method ?? 'GET';
  if (m === 'POST' || m === 'PATCH') { const raw = new Uint8Array(await new Promise<ArrayBuffer>((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result as ArrayBuffer); fr.readAsArrayBuffer(init.body as Blob); })), str = new TextDecoder('latin1').decode(raw), a = str.indexOf('\r\n\r\n') + 4, metaText = str.slice(a, str.indexOf('\r\n--', a)), cut = str.indexOf('\r\n\r\n', str.indexOf('application/octet-stream')) + 4, sealed = raw.slice(cut, str.lastIndexOf('\r\n--')); expect(new TextDecoder().decode(sealed)).not.toContain('"html"'); const parts = ['', metaText, await unsealText(sealed)]; const meta = JSON.parse(parts[1]!); const n = id ?? `f${files.size + 1}`, at = stamp(); files.set(n, { body: parts[2]!, at: Date.parse(at), docId: meta.appProperties.docId }); return j({ id: n, modifiedTime: at }); }
  if (url.includes('alt=media')) return new Response(await sealText(files.get(id!)!.body) as BlobPart);
  if (id) return j({ modifiedTime: new Date(files.get(id)!.at).toISOString() });
  return j({ files: [...files].map(([k, f]) => ({ id: k, name: 'x', modifiedTime: new Date(f.at).toISOString(), appProperties: { docId: f.docId } })) });
});
const { newDoc } = await import('../src/store'); const D = await import('../src/drive');
beforeEach(async () => { local.clear(); files.clear(); await D.connectDrive(); });
const edit = (id: string, html: string) => local.set(id, { ...local.get(id)!, html, dirty: true, updated: Date.now() + 1 });

it('two quick saves of a new document make one Drive file', async () => {
  const d = { ...newDoc('A', '<p>one</p>'), dirty: true }; local.set(d.id, d);
  await Promise.all([D.pushOne(d.id), D.pushDirty(), D.pushOne(d.id)]);
  expect(files.size).toBe(1); expect(local.get(d.id)).toMatchObject({ driveId: 'f1', dirty: false });
});
it('never overwrites what another device saved', async () => {
  const d = { ...newDoc('A', '<p>one</p>'), dirty: true }; local.set(d.id, d); await D.pushOne(d.id);
  const f = files.get('f1')!; files.set('f1', { ...f, body: f.body.replace('one', 'from phone'), at: clock += 60_000 });
  const seen: string[] = []; D.onPulled((id) => seen.push(id));
  edit(d.id, '<p>from laptop</p>'); await D.pushOne(d.id);
  const all = [...local.values()].map((x) => x.html).join(); expect(all).toContain('from laptop'); expect(all).toContain('from phone');
  files.set('f1', { ...files.get('f1')!, body: f.body.replace('one', 'phone again'), at: clock += 60_000 }); await D.pullAll();
  expect(local.get(d.id)!.html).toContain('phone again'); expect(seen).toContain(d.id);
});

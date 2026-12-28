import { h, toast } from '../ui/dom';
import { modal } from './ui';
import { field } from './dialogs';
import { I } from './icons';

const uri = (svg: string) => 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
export const iconUri = (name: string, color: string) => uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[name] ?? ''}</svg>`);

/** Original flat illustrations. Each takes an accent colour. Viewbox 160 x 110. */
type Art = { id: string; name: string; tags: string; svg: (c: string) => string };
const sky = '#dbeafe', dark = '#1e293b', warm = '#fbbf24', leaf = '#22c55e', skin = '#f1c9a5';
export const ART: Art[] = [
  { id: 'hills', name: 'Sunny hills', tags: 'nature landscape sun hills', svg: (c) => `<rect width="160" height="110" fill="${sky}"/><circle cx="124" cy="28" r="14" fill="${warm}"/><path d="M0 84q30-40 64-16t96-30v68H0z" fill="${leaf}"/><path d="M0 98q40-26 80-8t80-14v34H0z" fill="${c}" opacity=".85"/>` },
  { id: 'rocket', name: 'Rocket', tags: 'launch startup space growth', svg: (c) => `<rect width="160" height="110" fill="#0f172a"/><circle cx="20" cy="20" r="1.5" fill="#fff"/><circle cx="130" cy="14" r="1.5" fill="#fff"/><circle cx="144" cy="70" r="1.5" fill="#fff"/><path d="M80 14c18 14 20 40 14 62H66c-6-22-4-48 14-62z" fill="#f8fafc"/><circle cx="80" cy="42" r="8" fill="${c}"/><path d="M66 60 52 78l14-2zM94 60l14 18-14-2z" fill="${c}"/><path d="M72 78h16l-8 22z" fill="${warm}"/>` },
  { id: 'bulb', name: 'Idea', tags: 'idea light bulb think', svg: (c) => `<rect width="160" height="110" fill="${sky}"/><path d="M80 14a28 28 0 0 0-14 52v10h28V66a28 28 0 0 0-14-52z" fill="${warm}"/><rect x="68" y="78" width="24" height="8" rx="3" fill="${dark}"/><rect x="72" y="88" width="16" height="6" rx="3" fill="${dark}"/><path d="M30 40l-10-4M130 40l10-4M80 4V-2M40 18l-8-8M120 18l8-8" stroke="${c}" stroke-width="4" stroke-linecap="round"/>` },
  { id: 'laptop', name: 'Laptop', tags: 'work computer office laptop', svg: (c) => `<rect width="160" height="110" fill="${sky}"/><rect x="38" y="22" width="84" height="54" rx="5" fill="${dark}"/><rect x="43" y="27" width="74" height="44" rx="2" fill="${c}"/><path d="M44 36h30M44 44h50M44 52h40" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M26 80h108l-8 10H34z" fill="#94a3b8"/>` },
  { id: 'books', name: 'Books', tags: 'study school books reading', svg: (c) => `<rect width="160" height="110" fill="#fef3c7"/><rect x="34" y="62" width="92" height="16" rx="2" fill="${c}"/><rect x="42" y="46" width="76" height="16" rx="2" fill="${warm}"/><rect x="50" y="30" width="60" height="16" rx="2" fill="${leaf}"/><rect x="26" y="78" width="108" height="6" rx="3" fill="${dark}"/>` },
  { id: 'trophy', name: 'Trophy', tags: 'win award success trophy', svg: (c) => `<rect width="160" height="110" fill="${sky}"/><path d="M56 20h48v26a24 24 0 0 1-48 0z" fill="${warm}"/><path d="M56 26H40q0 22 18 24M104 26h16q0 22-18 24" fill="none" stroke="${warm}" stroke-width="5"/><rect x="74" y="66" width="12" height="14" fill="${warm}"/><rect x="58" y="80" width="44" height="10" rx="3" fill="${c}"/>` },
  { id: 'heart', name: 'Love', tags: 'love heart like', svg: (c) => `<rect width="160" height="110" fill="#ffe4e6"/><path d="M80 90C34 62 24 44 32 28 42 12 68 16 80 36 92 16 118 12 128 28c8 16-2 34-48 62z" fill="${c}"/>` },
  { id: 'plant', name: 'Plant', tags: 'plant nature green grow', svg: (c) => `<rect width="160" height="110" fill="#ecfccb"/><path d="M80 70V40M80 56C62 54 52 42 52 30c16 0 28 10 28 26zM80 48c16-2 28-12 28-26-16 0-28 10-28 26z" fill="${leaf}" stroke="${leaf}" stroke-width="3" stroke-linejoin="round"/><path d="M58 70h44l-6 28H64z" fill="${c}"/>` },
  { id: 'chart', name: 'Growth chart', tags: 'chart growth business data', svg: (c) => `<rect width="160" height="110" fill="#f8fafc"/><rect x="30" y="64" width="18" height="30" fill="${c}" opacity=".5"/><rect x="58" y="50" width="18" height="44" fill="${c}" opacity=".7"/><rect x="86" y="34" width="18" height="60" fill="${c}"/><path d="M30 52l30-14 28-10 40-14" fill="none" stroke="${warm}" stroke-width="4" stroke-linecap="round"/><path d="M118 8l12 2-4 12z" fill="${warm}"/>` },
  { id: 'gift', name: 'Gift', tags: 'gift party birthday', svg: (c) => `<rect width="160" height="110" fill="#fae8ff"/><rect x="42" y="46" width="76" height="46" rx="3" fill="${c}"/><rect x="36" y="34" width="88" height="16" rx="3" fill="${warm}"/><rect x="74" y="34" width="12" height="58" fill="#fff" opacity=".85"/><path d="M80 34c-8-20-28-14-20-4 4 4 14 4 20 4zM80 34c8-20 28-14 20-4-4 4-14 4-20 4z" fill="none" stroke="${warm}" stroke-width="4"/>` },
  { id: 'cal', name: 'Calendar', tags: 'calendar date plan schedule', svg: (c) => `<rect width="160" height="110" fill="${sky}"/><rect x="40" y="18" width="80" height="76" rx="6" fill="#fff"/><path d="M40 24a6 6 0 0 1 6-6h68a6 6 0 0 1 6 6v14H40z" fill="${c}"/><g fill="${dark}" opacity=".7"><circle cx="58" cy="54" r="4"/><circle cx="80" cy="54" r="4"/><circle cx="102" cy="54" r="4"/><circle cx="58" cy="74" r="4"/><circle cx="80" cy="74" r="4"/></g><circle cx="102" cy="74" r="6" fill="${warm}"/>` },
  { id: 'team', name: 'Team', tags: 'people team group together', svg: (c) => `<rect width="160" height="110" fill="#f1f5f9"/><g><circle cx="50" cy="42" r="12" fill="${skin}"/><path d="M28 94q0-34 22-34t22 34z" fill="${c}"/><circle cx="110" cy="42" r="12" fill="${skin}"/><path d="M88 94q0-34 22-34t22 34z" fill="${warm}"/><circle cx="80" cy="34" r="14" fill="${skin}"/><path d="M54 98q0-40 26-40t26 40z" fill="${leaf}"/></g>` },
  { id: 'mail', name: 'Letter', tags: 'mail email letter message', svg: (c) => `<rect width="160" height="110" fill="${sky}"/><rect x="30" y="26" width="100" height="62" rx="6" fill="#fff"/><path d="M30 32l50 34 50-34" fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"/>` },
  { id: 'flag', name: 'Goal flag', tags: 'goal flag mountain achieve', svg: (c) => `<rect width="160" height="110" fill="${sky}"/><path d="M0 100 56 40l26 30 22-24 56 54z" fill="#64748b"/><path d="M56 40l-12 14 12-4 8 8z" fill="#fff"/><path d="M104 46V14" stroke="${dark}" stroke-width="3"/><path d="M104 14h26l-8 8 8 8h-26z" fill="${c}"/>` },
  { id: 'phone', name: 'Phone', tags: 'phone mobile app', svg: (c) => `<rect width="160" height="110" fill="#f1f5f9"/><rect x="58" y="8" width="44" height="94" rx="8" fill="${dark}"/><rect x="62" y="16" width="36" height="76" rx="3" fill="${c}"/><circle cx="80" cy="97" r="2" fill="#fff"/><path d="M68 30h24M68 40h16" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` },
  { id: 'shield', name: 'Secure', tags: 'secure safety shield privacy', svg: (c) => `<rect width="160" height="110" fill="#ecfeff"/><path d="M80 10 120 24v30c0 22-16 36-40 46C56 90 40 76 40 54V24z" fill="${c}"/><path d="M62 54l14 14 24-28" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` },
];
export const artUri = (a: Art, c: string) => uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 110" width="320" height="220"><g>${a.svg(c)}</g></svg>`);

export function artDialog(run: (u: string, name: string) => void) {
  let c = '#2563eb'; const q = h('input', { type: 'search', placeholder: 'Search, e.g. growth, team, love', 'aria-label': 'Search illustrations' }) as HTMLInputElement; const grid = h('div.shapegrid');
  const col = h('input', { type: 'color', value: c, oninput: () => { c = col.value; draw(); } }) as HTMLInputElement;
  const draw = () => grid.replaceChildren(...ART.filter((a) => (a.name + a.tags).includes(q.value.toLowerCase().trim())).map((a) => h('button.shape', { type: 'button', title: a.name, onclick: () => { run(artUri(a, c), a.name); close(); } }, h('img', { src: artUri(a, c), alt: a.name, width: 120, height: 82 }), h('span', a.name))));
  q.oninput = draw; draw(); const close = modal('Illustrations', h('div', h('div.row2', field('Search', q), field('Accent colour', col)), grid), [{ label: 'Close' }], { wide: true });
}

export function iconsDialog(run: (u: string, name: string) => void) {
  let c = '#2563eb'; const q = h('input', { type: 'search', placeholder: 'Search icons', 'aria-label': 'Search icons' }) as HTMLInputElement; const grid = h('div.shapegrid.icons');
  const col = h('input', { type: 'color', value: c, oninput: () => { c = col.value; draw(); } }) as HTMLInputElement;
  const names = Object.keys(I).filter((k) => !/^(chevron|x|menu|rowAbove|rowBelow|colLeft|colRight|merge|split|alignL|alignC|alignR|alignJ)$/.test(k));
  const draw = () => grid.replaceChildren(...names.filter((n) => n.toLowerCase().includes(q.value.toLowerCase())).map((n) => h('button.shape', { type: 'button', title: n, onclick: () => { run(iconUri(n, c), n); close(); } }, h('img', { src: iconUri(n, c), alt: n, width: 40, height: 40 }))));
  q.oninput = draw; draw(); const close = modal('Icons', h('div', h('div.row2', field('Search', q), field('Colour', col)), grid), [{ label: 'Close' }], { wide: true });
}

/** Freehand drawing on a canvas, inserted as a picture. */
export function drawDialog(run: (u: string) => void) {
  const W = 640, Hh = 360; const cv = h('canvas.drawcv', { width: W, height: Hh }) as HTMLCanvasElement; const g = cv.getContext('2d')!;
  let color = '#1e293b', size = 4, erase = false, down = false; const hist: ImageData[] = [];
  g.lineCap = 'round'; g.lineJoin = 'round'; const snap = () => { hist.push(g.getImageData(0, 0, W, Hh)); if (hist.length > 30) hist.shift(); };
  const pos = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * Hh / r.height] as const; };
  cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); snap(); down = true; const [x, y] = pos(e); g.beginPath(); g.moveTo(x, y); g.lineTo(x + .01, y + .01); g.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; g.strokeStyle = color; g.lineWidth = erase ? size * 3 : size; g.stroke(); };
  cv.onpointermove = (e) => { if (!down) return; const [x, y] = pos(e); g.lineTo(x, y); g.stroke(); };
  cv.onpointerup = () => { down = false; };
  const colI = h('input', { type: 'color', value: color, oninput: () => { color = colI.value; erase = false; er.classList.remove('on'); } }) as HTMLInputElement;
  const sz = h('input', { type: 'range', min: '1', max: '24', value: '4', oninput: () => { size = +sz.value; } }) as HTMLInputElement;
  const er = h('button.btn.sm.ghost', { type: 'button', onclick: () => { erase = !erase; er.classList.toggle('on', erase); } }, 'Eraser') as HTMLButtonElement;
  const bar = h('div.drawbar', field('Colour', colI), field('Thickness', sz), er, h('button.btn.sm.ghost', { type: 'button', onclick: () => { const p = hist.pop(); if (p) g.putImageData(p, 0, 0); } }, 'Undo'), h('button.btn.sm.ghost', { type: 'button', onclick: () => { snap(); g.clearRect(0, 0, W, Hh); } }, 'Clear'));
  modal('Draw', h('div', bar, cv), [{ label: 'Cancel' }, { label: 'Insert drawing', primary: true, run: () => { const d = g.getImageData(0, 0, W, Hh).data; let ink = false; for (let i = 3; i < d.length; i += 16) if (d[i]) { ink = true; break; } if (!ink) { toast('Draw something first.', 'err'); return false; } run(cv.toDataURL('image/png')); } }], { wide: true });
}

/** Search free pictures on Wikimedia Commons and insert one with its credit. */
export function stockDialog(run: (dataUri: string, credit: string, alt: string) => void) {
  const q = h('input', { type: 'search', placeholder: 'Search pictures, e.g. mountain, tea, city', 'aria-label': 'Search pictures' }) as HTMLInputElement; const grid = h('div.shapegrid.stock'); const note = h('p.hint', 'Free pictures from Wikimedia Commons. The credit is added under the picture.');
  const go = async () => {
    const t = q.value.trim(); if (!t) return; note.textContent = 'Searching...'; grid.replaceChildren();
    try {
      const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=24&gsrsearch=${encodeURIComponent(t + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=900`;
      const j = await (await fetch(u)).json() as { query?: { pages: Record<string, { title: string; imageinfo?: { thumburl?: string; mime: string; extmetadata?: Record<string, { value: string }> }[] }> } };
      const pages = Object.values(j.query?.pages ?? {}).filter((p) => p.imageinfo?.[0]?.thumburl && /^image\/(jpeg|png)$/.test(p.imageinfo[0].mime));
      note.textContent = pages.length ? 'Pick a picture.' : 'Nothing found. Try another word.';
      for (const p of pages) {
        const ii = p.imageinfo![0]!, meta = ii.extmetadata ?? {}; const strip = (x?: string) => (x ?? '').replace(/<[^>]*>/g, '').trim();
        const credit = `${strip(meta.Artist?.value) || 'Unknown author'}, ${strip(meta.LicenseShortName?.value) || 'free licence'}, via Wikimedia Commons`;
        grid.append(h('button.shape', { type: 'button', title: p.title, onclick: async () => { note.textContent = 'Downloading...'; try { const b = await (await fetch(ii.thumburl!)).blob(); const d = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); }); run(d, credit, p.title.replace(/^File:|\.\w+$/g, '')); close(); } catch { note.textContent = 'Could not download that picture. Try another.'; } } }, h('img', { src: ii.thumburl, alt: p.title, width: 150, height: 100, loading: 'lazy', style: { objectFit: 'cover' } })));
      }
    } catch { note.textContent = 'Could not reach the picture search. Check your internet and try again.'; }
  };
  q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); void go(); } };
  const close = modal('Online pictures', h('div', h('div.searchrow', q, h('button.btn.sm', { type: 'button', onclick: () => void go() }, 'Search')), note, grid), [{ label: 'Close' }], { wide: true });
  setTimeout(() => q.focus(), 50);
}

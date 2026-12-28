// Ready-made pieces: cover pages, diagrams and art text. All plain HTML or SVG pictures, so they export like anything else.
import { h, toast } from '../ui/dom';
import { modal } from './ui';
import { field } from './dialogs';
import { ART, artUri } from './media';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PB = '<div class="pb" contenteditable="false"></div><p><br></p>';
const block = (bg: string, inner: string, pad = '60px 36px') => `<table class="callout" style="width: 100%"><tbody><tr><td style="background-color: ${bg}; padding: ${pad}">${inner}</td></tr></tbody></table>`;
const T = (t: string, size: number, color: string, extra = '') => `<p style="${extra}"><span style="font-size: ${size}pt; color: ${color}">${t}</span></p>`;
export type Cover = { name: string; html: (title: string, by: string, color: string) => string };
export const COVERS: Cover[] = [
  { name: 'Band', html: (t, by, c) => '<p><br></p>'.repeat(5) + block(c, `<b>${T(t, 32, '#ffffff')}</b>${T('Add a short subtitle', 14, '#e2e8f0')}`) + '<p><br></p>'.repeat(3) + T(by, 13, '#334155') + T(today(), 11, '#64748b') },
  { name: 'Picture', html: (t, by, c) => `<p style="text-align: center"><img src="${artUri(ART[0]!, c)}" alt="Cover picture" width="600" style="max-width: 100%"></p><p><br></p><b>${T(t, 34, '#0f172a', 'text-align: center')}</b>${T('Add a short subtitle', 14, '#64748b', 'text-align: center')}<p><br></p>${T(`${by} · ${today()}`, 11, '#334155', 'text-align: center')}` },
  { name: 'Lines', html: (t, by, c) => '<p><br></p>'.repeat(7) + `<p style="border-top: 3px solid ${c}; border-bottom: 3px solid ${c}; padding: 18px 0px; text-align: center"><span style="font-size: 30pt; color: #0f172a"><b>${t}</b></span></p>` + T('Add a short subtitle', 14, '#64748b', 'text-align: center') + '<p><br></p>'.repeat(6) + T(by, 12, '#334155', 'text-align: center') + T(today(), 11, '#64748b', 'text-align: center') },
  { name: 'Dark', html: (t, by, c) => block('#0f172a', '<p><br></p>'.repeat(7) + T(today(), 11, '#94a3b8') + `<b>${T(t, 34, '#ffffff')}</b>` + T('Add a short subtitle', 14, c) + '<p><br></p>'.repeat(9) + T(by, 12, '#e2e8f0'), '40px 40px') },
];
const today = () => new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'long', year: 'numeric' });
export const coverHtml = (c: Cover, title: string, by: string, color: string) => c.html(esc(title), esc(by), color) + PB;

export type DiagramKind = 'process' | 'cycle' | 'pyramid' | 'tree' | 'timeline' | 'list';
export const DIAGRAMS: [DiagramKind, string][] = [['process', 'Steps'], ['cycle', 'Cycle'], ['pyramid', 'Pyramid'], ['tree', 'Organisation'], ['timeline', 'Timeline'], ['list', 'Block list']];
/** Breaks a label into short lines that fit a box of `max` characters. */
function wrap(s: string, max: number) { const out: string[] = []; let l = ''; for (const w of s.split(/\s+/)) { if (l && (l + ' ' + w).length > max) { out.push(l); l = w; } else l = l ? l + ' ' + w : w; } if (l) out.push(l); return out.slice(0, 3); }
const text = (s: string, x: number, y: number, max: number, fill = '#fff', size = 15) => { const ls = wrap(s, max); return ls.map((l, i) => `<text x="${x}" y="${y + (i - (ls.length - 1) / 2) * (size + 3) + size * .35}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${size}" font-weight="600" fill="${fill}">${esc(l)}</text>`).join(''); };
export function diagramUri(kind: DiagramKind, items: string[], c: string): string {
  const n = Math.max(1, items.length), W = 640; let H = 220, b = '';
  const op = (i: number) => 1 - (i / Math.max(n, 4)) * .55;
  if (kind === 'process') { H = 130; const w = (W - 20) / n; b = items.map((t, i) => { const x = 10 + i * w, d = Math.min(22, w * .18); return `<path d="M${x} 15h${w - d - 4}l${d} 50-${d} 50H${x}l${i ? d : 0}-50z" fill="${c}" opacity="${op(i)}"/>${text(t, x + w / 2, 65, Math.max(6, Math.floor(w / 11)), '#fff', n > 5 ? 12 : 15)}`; }).join(''); }
  else if (kind === 'cycle') { H = 400; const cx = 320, cy = 200, r = 140, k = Math.min(54, 300 / n); b = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-opacity=".3" stroke-width="10"/>` + items.map((t, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n, m = a + Math.PI / n, mx = cx + r * Math.cos(m), my = cy + r * Math.sin(m), deg = (m * 180) / Math.PI + 90; const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); return `${n > 1 ? `<path d="M-9 -11 9 0-9 11z" fill="${c}" transform="translate(${mx} ${my}) rotate(${deg})"/>` : ''}<circle cx="${x}" cy="${y}" r="${k}" fill="${c}"/>${text(t, x, y, Math.floor(k / 4.2), '#fff', k < 44 ? 11 : 14)}`; }).join(''); }
  else if (kind === 'pyramid') { H = 60 * n + 10; const half = 250; b = items.map((t, i) => { const y = 5 + i * 60, a = (i / n) * half, z = ((i + 1) / n) * half; return `<path d="M${320 - a} ${y}H${320 + a}L${320 + z} ${y + 56}H${320 - z}z" fill="${c}" opacity="${1 - i * .5 / n}"/>${i === 0 && n > 1 ? text(t, 460, y + 26, 22, '#334155', 14) : text(t, 320, y + 30, Math.max(8, Math.floor(z / 5)))}`; }).join(''); }
  else if (kind === 'tree') { H = 200; const kids = items.slice(1), m = Math.max(1, kids.length), w = (W - 20) / m; b = `<rect x="220" y="10" width="200" height="56" rx="8" fill="${c}"/>${text(items[0] ?? '', 320, 38, 20)}` + (kids.length ? `<path d="M320 66v32M${10 + w / 2} 98H${10 + w * (m - .5)}" stroke="#94a3b8" stroke-width="2" fill="none"/>` : '') + kids.map((t, i) => { const x = 10 + i * w; return `<path d="M${x + w / 2} 98v26" stroke="#94a3b8" stroke-width="2"/><rect x="${x + 5}" y="124" width="${w - 10}" height="60" rx="8" fill="${c}" opacity=".78"/>${text(t, x + w / 2, 154, Math.max(6, Math.floor(w / 9.5)), '#fff', m > 5 ? 11 : 14)}`; }).join(''); }
  else if (kind === 'timeline') { H = 190; const w = (W - 20) / n; b = `<path d="M10 95H630" stroke="${c}" stroke-width="5" stroke-linecap="round" opacity=".35"/>` + items.map((t, i) => { const x = 10 + (i + .5) * w, up = i % 2 === 0; return `<path d="M${x} 95V${up ? 62 : 128}" stroke="#94a3b8" stroke-width="2"/><circle cx="${x}" cy="95" r="10" fill="${c}" stroke="#fff" stroke-width="3"/>${text(t, x, up ? 36 : 154, Math.max(8, Math.floor((w * 1.5) / 9)), '#1e293b', 14)}`; }).join(''); }
  else { const cols = Math.min(3, n), rw = Math.ceil(n / cols), w = (W - 20) / cols; H = rw * 90 + 10; b = items.map((t, i) => { const x = 10 + (i % cols) * w, y = 5 + Math.floor(i / cols) * 90; return `<rect x="${x + 5}" y="${y}" width="${w - 10}" height="80" rx="10" fill="${c}" opacity="${op(i)}"/>${text(t, x + w / 2, y + 40, Math.floor(w / 10))}`; }).join(''); }
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${b}</svg>`)));
}
export function diagramDialog(run: (uri: string, name: string) => void) {
  let kind: DiagramKind = 'process'; const ta = h('textarea', { rows: 5, value: 'Plan\nDesign\nBuild\nLaunch' }) as HTMLTextAreaElement, col = h('input', { type: 'color', value: '#2563eb' }) as HTMLInputElement, prev = h('img.diaprev', { alt: 'Diagram preview' }) as HTMLImageElement, kinds = h('div.diakinds');
  const items = () => ta.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 9); const uri = () => diagramUri(kind, items(), col.value);
  const draw = () => { prev.src = uri(); kinds.replaceChildren(...DIAGRAMS.map(([k, l]) => h('button.shape' + (k === kind ? '.on' : ''), { type: 'button', onclick: () => { kind = k; draw(); } }, h('img', { src: diagramUri(k, ['', '', '', ''], col.value), alt: '', width: 84, height: 50 }), h('span', l)))); };
  ta.oninput = col.oninput = draw; draw();
  modal('Diagram', h('div', kinds, h('div.row2', field('One item on each line (up to 9)', ta), field('Colour', col)), prev), [{ label: 'Cancel' }, { label: 'Insert diagram', primary: true, run: () => { if (!items().length) { toast('Type at least one item.', 'err'); return false; } run(uri(), `${DIAGRAMS.find((d) => d[0] === kind)![1]}: ${items().join(', ')}`); } }], { wide: true });
}

export const ART_TEXT: [string, Record<string, string>][] = [
  ['Blue shadow', { color: '#2563eb', fontWeight: 'bold', textShadow: '2px 2px 0 #bfdbfe' }], ['Outline', { color: '#ffffff', fontWeight: 'bold', textShadow: '-1px -1px 0 #0f172a, 1px -1px 0 #0f172a, -1px 1px 0 #0f172a, 1px 1px 0 #0f172a' }], ['Glow', { color: '#0891b2', fontWeight: 'bold', textShadow: '0 0 8px #67e8f9' }],
  ['Orange lift', { color: '#ea580c', fontWeight: 'bold', textShadow: '0 1px 0 #7c2d12, 0 2px 0 #7c2d12, 0 4px 6px rgba(0,0,0,.35)' }], ['Violet', { color: '#7c3aed', fontWeight: 'bold', letterSpacing: '2pt', textShadow: '1px 1px 3px rgba(76,29,149,.4)' }], ['Gold', { color: '#b45309', fontWeight: 'bold', textShadow: '1px 1px 0 #fde68a, 2px 2px 2px rgba(120,53,15,.4)' }],
];

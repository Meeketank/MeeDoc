import { h } from '../ui/dom';
import { icon, tb, closePop } from './ui';

export type RbOpts = { key?: string; text?: string; active?: () => boolean; big?: boolean };
/** Ribbon button: icon only, icon with text (three to a column) or big (icon over a two-line label). */
export function rb(name: string, label: string, run: (e: MouseEvent) => void, o: RbOpts = {}) {
  const b = tb(name, label, run, { key: o.key, active: o.active });
  if (o.text) b.append(h('span.rbl', o.text));
  if (o.big) { b.classList.add('big'); b.querySelector('svg')?.replaceWith(icon(name, 30)); } else if (o.text) b.classList.add('txt');
  return b;
}
/** Adds the small arrow that marks a button as opening a list. */
export function arrow(b: HTMLButtonElement) { (b.querySelector('.rbl') ?? b).append(icon('chevron', 10)); b.classList.add('drop'); b.setAttribute('aria-haspopup', 'true'); return b; }
export const split = (main: HTMLElement, drop: HTMLElement) => h('span.split', main, drop);
export const row = (...k: HTMLElement[]) => h('div.rrow', ...k);
export const rows = (...r: HTMLElement[]) => h('div.rrows', ...r);
export const col = (...k: HTMLElement[]) => h('div.rcol', ...k);
export const bar = () => h('i.rsep');

/** `first` groups shrink before the others when the window gets narrow (lower number goes first). */
export function group(label: string, ic: string, first: number, kids: HTMLElement[], launch?: [string, () => void]) {
  const g = h('div.rg', { role: 'group', 'aria-label': label }); g.dataset.first = String(first);
  const open = h('button.rb.big.gopen', { type: 'button', title: label, 'aria-expanded': 'false', 'aria-haspopup': 'true', onmousedown: (e: Event) => e.preventDefault(), onclick: () => (g.classList.contains('open') ? shut() : openGroup(g)) }, icon(ic, 30), h('span.rbl', label, icon('chevron', 10)));
  g.append(h('div.gbody', ...kids), open, h('div.glabel', h('span', label), launch ? h('button.launch', { type: 'button', title: launch[0], 'aria-label': launch[0], onmousedown: (e: Event) => e.preventDefault(), onclick: launch[1] }, icon('launch', 10)) : null));
  return g;
}
export function openGroup(g: HTMLElement) {
  shut(); if (!g.classList.contains('folded')) return;
  g.classList.add('open'); g.querySelector('.gopen')!.setAttribute('aria-expanded', 'true');
  const r = g.getBoundingClientRect(), b = g.querySelector<HTMLElement>('.gbody')!;
  b.style.top = `${r.bottom + 6}px`; b.style.left = `${Math.max(8, Math.min(r.left, innerWidth - b.offsetWidth - 8))}px`;
}
const shut = () => document.querySelectorAll<HTMLElement>('.rg.open').forEach((g) => { g.classList.remove('open'); const b = g.querySelector<HTMLElement>('.gbody')!; b.style.top = b.style.left = ''; g.querySelector('.gopen')!.setAttribute('aria-expanded', 'false'); });
export function closeGroups() { shut(); }
/** Fly-outs close on an outside press, on Escape, and after a command that is not itself a menu or a text box. */
export function watchGroups() {
  const down = (e: Event) => { const t = e.target as HTMLElement; if (!t.closest('.rg.open,.pop')) shut(); };
  const click = (e: Event) => { const b = (e.target as HTMLElement).closest('button'); if (b && !b.matches('.drop,.gopen,.gexp') && b.closest('.rg.open .gbody,.pop')) setTimeout(shut); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { shut(); closePop(); } };
  document.addEventListener('mousedown', down, true); document.addEventListener('click', click); document.addEventListener('keydown', key);
  return () => { document.removeEventListener('mousedown', down, true); document.removeEventListener('click', click); document.removeEventListener('keydown', key); };
}

/** Shrinks groups one step at a time (drop small labels, then fold into one button) until the tab fits on one row. */
export function fit(panel: HTMLElement) {
  shut();
  const gs = Array.from(panel.querySelectorAll<HTMLElement>(':scope > .rg')); gs.forEach((g) => g.classList.remove('compact', 'folded'));
  if (matchMedia('(max-width:640px)').matches) return; // phones scroll one strip instead
  const order = [...gs].sort((a, b) => +a.dataset.first! - +b.dataset.first!);
  const steps = [...order.filter((g) => g.querySelector('.rcol .txt')).map((g) => [g, 'compact'] as const), ...order.map((g) => [g, 'folded'] as const)];
const over = () => panel.scrollWidth > panel.clientWidth + 1;
  for (const [g, c] of steps) { if (!over()) break; if (c === 'compact' || g.offsetWidth > 90) g.classList.add(c); }
  // folding one group can leave room to open a more useful one again
  for (const g of order.reverse()) if (g.classList.contains('folded')) { g.classList.remove('folded'); if (over()) g.classList.add('folded'); }
}

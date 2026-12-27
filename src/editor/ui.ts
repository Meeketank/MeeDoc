import { h, svgIcon } from '../ui/dom';
import { I } from './icons';

export const icon = (name: string, size = 18) => svgIcon(I[name] ?? '', size);

/** A toolbar button that never steals focus from the page (so the selection survives the click). */
export function tb(name: string, label: string, run: (e: MouseEvent) => void, opts: { key?: string; text?: string; active?: () => boolean } = {}) {
  const b = h('button.rb', { type: 'button', title: opts.key ? `${label} (${opts.key})` : label, 'aria-label': label, onmousedown: (e: Event) => e.preventDefault(), onclick: (e: MouseEvent) => run(e) }, name ? icon(name) : null, opts.text ? h('span', opts.text) : null) as HTMLButtonElement;
  if (opts.active) (b as HTMLButtonElement & { _act?: () => boolean })._act = opts.active;
  return b;
}
export const refreshActive = (root: HTMLElement) => root.querySelectorAll<HTMLButtonElement & { _act?: () => boolean }>('button.rb').forEach((b) => { if (b._act) { let on = false; try { on = b._act(); } catch { /* ignore */ } b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } });

let openPop: { el: HTMLElement; close: () => void } | null = null;
export function closePop() { openPop?.close(); openPop = null; }
/** Floating panel under (or above, on small screens) an anchor. Closes on outside click or Escape. */
export function popover(anchor: HTMLElement, content: HTMLElement, opts: { align?: 'left' | 'right' } = {}) {
  closePop();
  const el = h('div.pop', { role: 'dialog', onmousedown: (e: Event) => { if (!(e.target as HTMLElement).closest('input,select,textarea')) e.preventDefault(); } }, content);
  document.body.append(el);
  const r = anchor.getBoundingClientRect();
  const place = () => {
    const w = el.offsetWidth, hh = el.offsetHeight;
    let left = opts.align === 'right' ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, innerWidth - w - 8));
    let top = r.bottom + 6; if (top + hh > innerHeight - 8) top = Math.max(8, r.top - hh - 6);
    el.style.left = left + 'px'; el.style.top = top + 'px';
  };
  place(); requestAnimationFrame(place);
  const out = (e: Event) => { if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) close(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', key, true); el.remove(); if (openPop?.el === el) openPop = null; };
  setTimeout(() => { document.addEventListener('mousedown', out, true); document.addEventListener('keydown', key, true); });
  openPop = { el, close };
  return close;
}

/** A button with a small arrow that opens a list of choices. */
export function menuButton(name: string, label: string, items: () => ({ label: string; hint?: string; run: () => void; icon?: string; sep?: boolean } | null)[], text?: string) {
  const b = tb(name, label, () => {
    const list = h('div.menu', ...items().filter(Boolean).map((it) => it!.sep ? h('hr') : h('button.mi', { type: 'button', onclick: () => { closePop(); it!.run(); } }, it!.icon ? icon(it!.icon, 16) : h('span.mispace'), h('span.milabel', it!.label), it!.hint ? h('kbd', it!.hint) : null)));
    popover(b, list);
  }, { text });
  b.append(icon('chevron', 12)); b.classList.add('drop');
  return b;
}

export function modal(title: string, body: HTMLElement, actions: { label: string; primary?: boolean; run?: () => boolean | void }[] = [], opts: { wide?: boolean } = {}) {
  closePop();
  let closing = false;
  const close = () => { if (closing) return; closing = true; document.removeEventListener('keydown', esc); dlg.classList.add('out'); setTimeout(() => dlg.remove(), 150); };
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  const dlg = h('div.dlg', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onmousedown: (e: Event) => { if (e.target === dlg) close(); } },
    h('div.dlgbox' + (opts.wide ? '.wide' : ''), h('div.dlghead', h('h3', title), h('button.ib.xbtn', { 'aria-label': 'Close', onclick: close }, icon('x'))), body,
      actions.length ? h('div.dlgfoot', ...actions.map((a) => h('button.btn' + (a.primary ? '' : '.ghost'), { type: 'button', onclick: () => { if (a.run?.() !== false) close(); } }, a.label))) : null));
  document.addEventListener('keydown', esc);
  document.body.append(dlg);
  dlg.querySelector<HTMLElement>('input,select,textarea')?.focus();
  return close;
}

export const PALETTE = ['#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#cccccc', '#efefef', '#ffffff',
  '#e03131', '#f76707', '#f59f00', '#2f9e44', '#0c8599', '#1971c2', '#6741d9', '#c2255c',
  '#ff8787', '#ffa94d', '#ffe066', '#8ce99a', '#66d9e8', '#74c0fc', '#b197fc', '#faa2c1',
  '#ffe3e3', '#fff0d6', '#fff9db', '#e6fcf5', '#e3fafc', '#dbe4ff', '#f3e8ff', '#ffdeeb'];
export function colorPanel(pick: (c: string | null) => void, label: string) {
  const input = h('input', { type: 'color', value: '#2563eb', 'aria-label': 'Custom colour' });
  return h('div.colors', h('div.colhead', label), h('div.swgrid', ...PALETTE.map((c) => h('button.sw', { type: 'button', style: { background: c }, 'aria-label': c, title: c, onclick: () => pick(c) }))),
    h('div.colfoot', h('button.btn.ghost.sm', { type: 'button', onclick: () => pick(null) }, label.startsWith('Text') ? 'Automatic' : 'No colour'), h('label.custom', h('span', 'Custom'), input, h('button.btn.sm', { type: 'button', onclick: () => pick((input as HTMLInputElement).value) }, 'Use'))));
}
export const debounce = <A extends unknown[]>(fn: (...a: A) => void, ms: number) => { let t: ReturnType<typeof setTimeout>; const f = (...a: A) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.flush = (...a: A) => { clearTimeout(t); fn(...a); }; return f; };

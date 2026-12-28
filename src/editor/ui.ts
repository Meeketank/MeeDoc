import { h, svgIcon, toast } from '../ui/dom';
import { I } from './icons';
import { R } from './ricons';

export const icon = (name: string, size = 18) => svgIcon(R[name] ?? I[name] ?? '', size);

/** A toolbar button that never steals focus from the page (so the selection survives the click). */
export function tb(name: string, label: string, run: (e: MouseEvent) => void, opts: { key?: string; text?: string; active?: () => boolean } = {}) {
  const b = h('button.rb', { type: 'button', title: opts.key ? `${label} (${opts.key})` : label, 'aria-label': label, onmousedown: (e: Event) => e.preventDefault(), onclick: (e: MouseEvent) => run(e) }, name ? icon(name) : null, opts.text ? h('span', opts.text) : null) as HTMLButtonElement;
  if (opts.active) (b as HTMLButtonElement & { _act?: () => boolean })._act = opts.active;
  return b;
}
export const refreshActive = (root: HTMLElement) => root.querySelectorAll<HTMLButtonElement & { _act?: () => boolean }>('button.rb').forEach((b) => { if (b._act) { let on = false; try { on = b._act(); } catch { /* ignore */ } b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } });

let openPop: { el: HTMLElement; anchor: HTMLElement; close: () => void } | null = null;
export function closePop() { openPop?.close(); openPop = null; }
/** Floating panel under (or above, on small screens) an anchor. Closes on outside click or Escape. */
export function popover(anchor: HTMLElement, content: HTMLElement, opts: { align?: 'left' | 'right'; at?: [number, number] } = {}) {
  const same = openPop?.anchor === anchor; closePop(); if (same) return () => undefined;
  const el = h('div.pop', { role: 'dialog', onmousedown: (e: Event) => { if (!(e.target as HTMLElement).closest('input,select,textarea')) e.preventDefault(); } }, content);
  document.body.append(el);
  const r = anchor.getBoundingClientRect();
  const place = () => {
    const w = el.offsetWidth, hh = el.offsetHeight; if (opts.at) { el.style.left = Math.max(8, Math.min(opts.at[0], innerWidth - w - 8)) + 'px'; el.style.top = Math.max(8, Math.min(opts.at[1], innerHeight - hh - 8)) + 'px'; return; }
    let left = opts.align === 'right' ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, innerWidth - w - 8));
    let top = r.bottom + 6; if (top + hh > innerHeight - 8) top = Math.max(8, r.top - hh - 6);
    el.style.left = left + 'px'; el.style.top = top + 'px';
  };
  place(); requestAnimationFrame(place);
  const out = (e: Event) => { if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) close(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { close(); return; } if (!/^(Arrow(Up|Down)|Home|End)$/.test(e.key) || (e.target as HTMLElement).closest?.('input,select,textarea')) return;
    const all = Array.from(el.querySelectorAll<HTMLElement>('.menu .mi')); if (!all.length) return; e.preventDefault(); e.stopPropagation(); const i = all.indexOf(document.activeElement as HTMLElement), n = all.length;
    all[e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'ArrowDown' ? (i + 1) % n : (i < 1 ? n : i) - 1]!.focus();
  };
  const close = () => { document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', key, true); el.remove(); if (openPop?.el === el) openPop = null; };
  setTimeout(() => { document.addEventListener('mousedown', out, true); document.addEventListener('keydown', key, true); });
  openPop = { el, anchor, close };
  return close;
}

export type Item = { label: string; hint?: string; run?: () => void; icon?: string; pic?: HTMLElement; on?: boolean; sep?: boolean; style?: string };
export const SEP: Item = { label: '', sep: true };
/** Opens a list of choices under a button. `on` marks the current choice. */
export const menu = (anchor: HTMLElement, items: Item[]) => { popover(anchor, menuList(items)); };
const menuList = (items: Item[]) => h('div.menu', { role: 'menu' }, ...items.map((it) => it.sep ? h('hr') : it.run ? h('button.mi' + (it.on ? '.on' : ''), { type: 'button', role: 'menuitem', onclick: () => { closePop(); it.run!(); } },
    it.pic ?? (it.icon ? icon(it.icon, 18) : it.on ? icon('tick', 16) : h('span.mispace')), h('span.milabel', { style: it.style ?? '' }, it.label), it.hint ? h('kbd', it.hint) : null) : h('div.mihead', it.label)));
/** The right-click menu. `strip` is an optional row of buttons above the list. Doubled or dangling separators are dropped. */
export function ctxMenu(at: [number, number], items: Item[], strip?: HTMLElement) {
  const list = items.filter((it, i) => !it.sep || (i > 0 && !items[i - 1]!.sep && items.slice(i + 1).some((x) => !x.sep))); closePop(); if (!list.length) return;
  const spot = h('i'); popover(spot, h('div.ctx', strip ?? null, menuList(list)), { at });
}
export const at = (e: MouseEvent): [number, number] => [e.clientX, e.clientY];
/** Cut, copy and paste for an ordinary text box. */
export function fieldMenu(i: HTMLInputElement | HTMLTextAreaElement): Item[] {
  const some = i.selectionStart === null || i.selectionStart !== i.selectionEnd, go = (cmd: string) => () => { i.focus(); document.execCommand(cmd); }, edit = !i.readOnly && !i.disabled;
  return [...(some && edit ? [{ label: 'Cut', icon: 'cut', hint: 'Ctrl X', run: go('cut') }] : []), ...(some ? [{ label: 'Copy', icon: 'copy', hint: 'Ctrl C', run: go('copy') }] : []),
    ...(edit ? [{ label: 'Paste', icon: 'paste', hint: 'Ctrl V', run: () => { navigator.clipboard.readText().then((t) => { i.focus(); document.execCommand('insertText', false, t); }, () => toast('Your browser blocked reading the clipboard. Press Ctrl V instead.', 'err')); } }] : []),
    SEP, { label: 'Select all', icon: 'select', hint: 'Ctrl A', run: () => { i.focus(); i.select(); } }];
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

/** One-line question in a window. Runs with the trimmed answer; an empty answer is refused unless allowed. */
export function ask(title: string, label: string, value: string, run: (v: string) => void, placeholder = '', empty = false) {
  const i = h('input', { type: 'text', value, placeholder, maxLength: 1000 }) as HTMLInputElement;
  const go = () => { const v = i.value.trim(); if (!v && !empty) { i.focus(); return false; } run(v); return true; };
  const close = modal(title, h('label.afield', h('span', label), i), [{ label: 'Cancel' }, { label: 'OK', primary: true, run: go }]);
  i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (go()) close(); } }; i.select();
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
export const debounce = <A extends unknown[]>(fn: (...a: A) => void, ms: number) => { let t: ReturnType<typeof setTimeout>; const f = (...a: A) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.flush = (...a: A) => { clearTimeout(t); fn(...a); }; f.cancel = () => clearTimeout(t); return f; };

// Mail merge, compare, writing check and cross references. The text logic is free of the editor so it can be tested alone.
import { csvToHtml } from '../io/text';

// ---------- mail merge ----------
export type MergeList = { cols: string[]; rows: string[][] };
/** Reads a CSV file or cells pasted from a spreadsheet. The first line holds the column names. */
export function readList(text: string): MergeList | null {
  const t = text.trim(); if (!t) return null;
  const tabbed = t.split('\n')[0]!.includes('\t');
  const grid = tabbed ? t.split(/\r?\n/).map((l) => l.split('\t')) : Array.from(new DOMParser().parseFromString(csvToHtml(t), 'text/html').querySelectorAll('tr'), (r) => Array.from(r.children, (c) => c.textContent ?? ''));
  const [head, ...rows] = grid.map((r) => r.map((c) => c.trim())); if (!head?.some(Boolean) || !rows.length) return null;
  return { cols: head.map((c, i) => c || `Column ${i + 1}`), rows: rows.filter((r) => r.some(Boolean)) };
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Puts one person's details in place of every \u00abField\u00bb. Fields with no match stay as they are, so a typing slip is easy to see. */
export const fillFields = (html: string, list: MergeList, row: string[]) => html.replace(/\u00ab([^\u00ab\u00bb<]+)\u00bb/g, (all, f: string) => { const i = list.cols.findIndex((c) => esc(c).toLowerCase() === f.trim().toLowerCase()); return i < 0 ? all : esc(row[i] ?? ''); });
export const mergeAll = (html: string, list: MergeList) => list.rows.map((r) => fillFields(html, list, r)).join('<div class="pb"></div>');

// ---------- compare ----------
type Op<T> = { k: 'same' | 'del' | 'ins'; v: T; w?: T };
/** Longest common run of items, with the shared start and end taken off first. */
export function diff<T>(a: T[], b: T[], key: (x: T) => string): Op<T>[] {
  const A = a.map(key), B = b.map(key); let s = 0, e = 0;
  while (s < A.length && s < B.length && A[s] === B[s]) s++;
  while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const n = A.length - s - e, m = B.length - s - e, W = m + 1, mid: Op<T>[] = [];
  if (n * m > 2.5e7) { for (let i = 0; i < n; i++) mid.push({ k: 'del', v: a[s + i]! }); for (let j = 0; j < m; j++) mid.push({ k: 'ins', v: b[s + j]! }); } // shortcut: huge rewrites show as replaced, switch to a linear-space diff if that matters
  else {
    const L = new Uint16Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * W + j] = A[s + i] === B[s + j] ? L[(i + 1) * W + j + 1]! + 1 : Math.max(L[(i + 1) * W + j]!, L[i * W + j + 1]!);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[s + i] === B[s + j]) mid.push({ k: 'same', v: a[s + i++]!, w: b[s + j++]! });
      else if (j >= m || (i < n && L[(i + 1) * W + j]! >= L[i * W + j + 1]!)) mid.push({ k: 'del', v: a[s + i++]! });
      else mid.push({ k: 'ins', v: b[s + j++]! });
    }
  }
  return [...a.slice(0, s).map((v, i) => ({ k: 'same' as const, v, w: b[i]! })), ...mid, ...a.slice(a.length - e).map((v, i) => ({ k: 'same' as const, v, w: b[b.length - e + i]! }))];
}
const words = (s: string) => s.match(/\s+|[\p{L}\p{N}'\u2019]+|[^\s\p{L}\p{N}]/gu) ?? [];
/** One document showing what changed from `before` to `after`, as suggestions that can be accepted or rejected. */
export function compareHtml(before: string, after: string, by: string): string {
  const now = String(Date.now()), parse = (h: string) => new DOMParser().parseFromString(h, 'text/html').body;
  const blocks = (h: string) => Array.from(parse(h).childNodes).filter((n) => n.nodeType === 1 || n.textContent!.trim()).map((n) => { if (n.nodeType === 1) return n as HTMLElement; const p = document.createElement('p'); p.textContent = n.textContent; return p; });
  const tag = (t: string, text: string) => `<${t} data-by="${esc(by).replace(/"/g, '&quot;')}" data-t="${now}">${esc(text)}</${t}>`;
  const whole = (el: HTMLElement, t: 'ins' | 'del') => { if (el.matches('.toc')) return t === 'ins' ? el.outerHTML : ''; const c = el.cloneNode(true) as HTMLElement, w = document.createTreeWalker(c, 4), ns: Text[] = []; while (w.nextNode()) ns.push(w.currentNode as Text); for (const n of ns) if (n.data.trim()) { const m = document.createElement(t); m.dataset.by = by; m.dataset.t = now; n.replaceWith(m); m.append(n); } return c.outerHTML; };
  const simple = (e: HTMLElement) => /^(P|H[1-6])$/.test(e.tagName) && !e.querySelector('img,.eq,.fn');
  const inner = (a: HTMLElement, b: HTMLElement): string | null => {
    if (!simple(a) || !simple(b)) return null;
    const ops = diff(words(a.textContent!), words(b.textContent!), (x) => x), same = ops.filter((o) => o.k === 'same').reduce((n, o) => n + o.v.length, 0);
    if (same < Math.max(a.textContent!.length, b.textContent!.length) * .4) return null;
    const out = b.cloneNode(false) as HTMLElement; let h = '';
    for (let i = 0; i < ops.length;) { const k = ops[i]!.k; let t = ''; while (i < ops.length && ops[i]!.k === k) t += ops[i++]!.v; h += k === 'same' ? esc(t) : tag(k, t); }
    out.innerHTML = h; return out.outerHTML; // shortcut: bold and colours inside a changed paragraph are dropped, compare run by run if people ask
  };
  const ops = diff(blocks(before), blocks(after), (e) => e.matches('.toc') ? 'toc' : e.tagName + e.textContent!.replace(/\s+/g, ' ').trim() + Array.from(e.querySelectorAll('img'), (i) => (i.getAttribute('src') ?? '').slice(-80)).join()); let out = '';
  for (let i = 0; i < ops.length;) {
    if (ops[i]!.k === 'same') { out += (ops[i]!.w ?? ops[i]!.v).outerHTML; i++; continue; }
    const d: HTMLElement[] = [], n: HTMLElement[] = []; while (i < ops.length && ops[i]!.k !== 'same') { (ops[i]!.k === 'del' ? d : n).push(ops[i]!.v); i++; }
    let j = 0; for (const x of d) { let hit = -1, h: string | null = null; for (let q = j; q < Math.min(n.length, j + 4) && !h; q++) { h = inner(x, n[q]!); if (h) hit = q; } if (h) { for (; j < hit; j++) out += whole(n[j]!, 'ins'); out += h; j++; } else out += whole(x, 'del'); }
    for (; j < n.length; j++) out += whole(n[j]!, 'ins');
  }
  return out || '<p><br></p>';
}

// ---------- writing check ----------
export type Issue = { at: number; end: number; kind: string; tip: string; fix?: string };
const TYPO: Record<string, string> = Object.fromEntries('teh the|recieve receive|recieved received|seperate separate|seperately separately|definately definitely|occured occurred|occurence occurrence|untill until|wich which|becuase because|beleive believe|acheive achieve|accomodate accommodate|adress address|agressive aggressive|apparantly apparently|arguement argument|begining beginning|calender calendar|commited committed|comittee committee|completly completely|concious conscious|dependant dependent|dissapear disappear|embarass embarrass|enviroment environment|existance existence|experiance experience|finaly finally|foriegn foreign|goverment government|gaurantee guarantee|happend happened|immediatly immediately|independant independent|knowlege knowledge|maintainance maintenance|neccessary necessary|necessery necessary|noticable noticeable|occassion occasion|oppurtunity opportunity|persistant persistent|posession possession|prefered preferred|priviledge privilege|proffesional professional|publically publicly|reccomend recommend|recomend recommend|refered referred|relevent relevant|religous religious|rember remember|responsability responsibility|shedule schedule|succesful successful|successfull successful|suprise surprise|tommorow tomorrow|tommorrow tomorrow|truely truly|unfortunatly unfortunately|wierd weird|writting writing|alot a lot|thier their|dont don\'t|doesnt doesn\'t|didnt didn\'t|cant can\'t|wont won\'t|isnt isn\'t|wasnt wasn\'t|im I\'m|ive I\'ve'.split('|').map((x) => { const i = x.indexOf(' '); return [x.slice(0, i), x.slice(i + 1)]; }));
const WORDY: Record<string, string> = { 'in order to': 'to', 'due to the fact that': 'because', 'at this point in time': 'now', 'in the event that': 'if', 'a large number of': 'many', 'in spite of the fact that': 'although', 'has the ability to': 'can', 'with regard to': 'about', 'for the purpose of': 'for', 'until such time as': 'until', 'could of': 'could have', 'should of': 'should have', 'would of': 'would have' };
const AN = /^(?:[aeiou]|hour|honest|honou?r|heir)/i, NOT_AN = /^(?:uni(?!n)|use|user|usual|util|euro|eu|one\b|once|ubiq|u\b)/i;
/** Looks through one paragraph. Everything runs on this device. */
export function checkText(t: string, english = true): Issue[] {
  const out: Issue[] = [], add = (at: number, len: number, kind: string, tip: string, fix?: string) => out.push({ at, end: at + len, kind, tip, fix });
  const each = (rx: RegExp, f: (m: RegExpExecArray) => void) => { for (let m = rx.exec(t); m; m = rx.exec(t)) f(m); };
  each(/(?<![\p{L}\p{N}])(\p{L}+)[ \u00a0]+(\1)(?![\p{L}\p{N}'\u2019])/giu, (m) => { if (!/^(that|had|ha|no|very|bye)$/i.test(m[1]!)) add(m.index, m[0].length, 'Repeated word', `"${m[1]}" is written twice.`, m[1]); });
  each(/(?<=\S) {2,}(?=\S)/g, (m) => add(m.index, m[0].length, 'Extra space', 'More than one space.', ' '));
  each(/[ \u00a0]+(?=[,;!?](?:\s|$))/g, (m) => add(m.index, m[0].length + 1, 'Spacing', 'No space is needed before this mark.', t[m.index + m[0].length]));
  each(/(\p{L}),(?=\p{L})/gu, (m) => add(m.index, 2, 'Spacing', 'Add a space after the comma.', `${m[1]}, `));
  if (!english) return out.sort((a, b) => a.at - b.at);
  each(/[\p{L}'\u2019]+/gu, (m) => { const f = TYPO[m[0].toLowerCase()]; if (f) add(m.index, m[0].length, 'Spelling', `Did you mean "${f}"?`, /^\p{Lu}/u.test(m[0]) ? f[0]!.toUpperCase() + f.slice(1) : f); });
  each(/(?<![\p{L}\p{N}'\u2019.])i(?=[ '\u2019])/gu, (m) => add(m.index, 1, 'Capital letter', '"I" is always a capital.', 'I'));
  each(/(?<=[\p{L}\d)][.!?] )\p{Ll}\p{L}+/gu, (m) => { if (!/(?:e\.g|i\.e|etc|vs|mr|mrs|dr|no|approx)\.\s$/i.test(t.slice(Math.max(0, m.index - 9), m.index))) add(m.index, m[0].length, 'Capital letter', 'Start the sentence with a capital.', m[0][0]!.toUpperCase() + m[0].slice(1)); });
  each(/(?<![\p{L}\p{N}])(an?) (\p{L}+)/giu, (m) => { const w = m[2]!; if (/^\p{Lu}{2,}$/u.test(w)) return; const an = AN.test(w) && !NOT_AN.test(w), has = m[1]!.toLowerCase() === 'an'; if (an !== has) add(m.index, m[1]!.length, 'a or an', `Write "${an ? 'an' : 'a'} ${w}".`, (m[1]![0] === 'A' ? 'A' : 'a') + (an ? 'n' : '')); });
  for (const [k, v] of Object.entries(WORDY)) each(new RegExp(`(?<!\\p{L})${k}(?!\\p{L})`, 'giu'), (m) => add(m.index, k.length, / of$/.test(k) && v.endsWith('have') ? 'Grammar' : 'Wordy', `"${v}" says the same.`, /^\p{Lu}/u.test(m[0]) ? v[0]!.toUpperCase() + v.slice(1) : v));
  each(/[^.!?]+[.!?]*/g, (m) => { const n = (m[0].match(/[\p{L}\p{N}'\u2019]+/gu) ?? []).length; if (n > 35) add(m.index + (m[0].length - m[0].trimStart().length), m[0].trim().length, 'Long sentence', `${n} words. Two shorter sentences read easier.`); });
  return out.sort((a, b) => a.at - b.at);
}
/** Flesch reading ease, 0 to 100, higher is easier. Null when there is too little text. */
export function readingEase(t: string): number | null {
  const w = t.match(/[A-Za-z']+/g) ?? []; const s = (t.match(/[.!?]+(\s|$)/g) ?? []).length; if (w.length < 30 || s < 3) return null;
  const syl = w.reduce((n, x) => n + Math.max(1, (x.toLowerCase().replace(/e$/, '').match(/[aeiouy]+/g) ?? []).length), 0);
  return Math.round(Math.min(100, Math.max(0, 206.835 - 1.015 * (w.length / s) - 84.6 * (syl / w.length))));
}

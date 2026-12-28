// Spelling for English documents, from a word list that ships with MeeDoc (SCOWL, licence in /licenses/scowl-words.txt).
import url from './words.txt?url';
const EXTRA = "don't can't won't isn't aren't wasn't weren't doesn't didn't haven't hasn't hadn't couldn't shouldn't wouldn't mustn't needn't i'm i've i'll i'd you're you've you'll you'd we're we've we'll we'd they're they've they'll they'd he'll he'd she'll she'd it'll that'll there'll who'll who'd what're o'clock y'all " + 'app apps wifi selfie selfies smartphone smartphones lakh lakhs crore crores rupee rupees login logins username usernames dataset datasets analytics webpage webpages signup podcast podcasts emoji emojis hashtag hashtags screenshot screenshots checkbox checkboxes dropdown touchscreen chatbot chatbots startup startups freelancer freelancers fintech crowdfunding onboarding workflow workflows timeline timelines playlist whiteboard ebook ebooks unsubscribe';
let rank: Map<string, number> | null = null, going: Promise<void> | null = null;
const KEY = 'meedoc.words'; const own = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } })()), skip = new Set<string>(), memo = new Map<string, boolean>();
const norm = (w: string) => w.toLowerCase().replace(/\u2019/g, "'");

export function useWords(text: string) { rank = new Map(); text.split('\n').forEach((l, t) => l.split(' ').forEach((w) => rank!.set(w, t))); EXTRA.split(' ').forEach((w) => rank!.has(w) || rank!.set(w, 2)); memo.clear(); }
export const loadWords = () => (going ??= fetch(url).then((r) => { if (!r.ok) throw new Error('words'); return r.text(); }).then(useWords).catch(() => { going = null; }));
export const spellReady = () => !!rank;
/** Adds a word for good on this device, or skips it until the page is closed. */
export function learnWord(w: string, forGood: boolean) { (forGood ? own : skip).add(norm(w)); memo.clear(); if (forGood) try { localStorage.setItem(KEY, JSON.stringify([...own])); } catch { /* storage full */ } }

const has = (w: string) => rank!.has(w) || own.has(w) || skip.has(w);
function* near(w: string) { // every word one slip away
  const L = "abcdefghijklmnopqrstuvwxyz'";
  for (let i = 0; i <= w.length; i++) {
    const a = w.slice(0, i), b = w.slice(i); if (b) yield a + b.slice(1); if (b.length > 1) yield a + b[1] + b[0] + b.slice(2);
    for (const c of L) { if (b) yield a + c + b.slice(1); yield a + c + b; }
  }
}
/** Should this word be underlined? Names (capitals) are only marked when they look like a slip of an everyday word. */
export function misspelt(raw: string): boolean {
  if (!rank || raw.length < 2 || /[^A-Za-z'\u2019]/.test(raw) || /[A-Z]/.test(raw.slice(1))) return false;
  const hit = memo.get(raw); if (hit !== undefined) return hit;
  const w = norm(raw).replace(/^'+|'+$/g, ''), bare = w.replace(/'s$/, ''); let bad = !!w && !has(w) && !has(bare);
  if (bad && /^[A-Z]/.test(raw)) { bad = false; if (w.length > 4) for (const n of near(bare)) if (rank.get(n) === 0) { bad = true; break; } }
  memo.set(raw, bad); return bad;
}
function dist(a: string, b: string, max: number) { // edits, a swap of neighbours counts once
  let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; let low = i; for (let j = 1; j <= b.length; j++) { const same = a[i - 1] === b[j - 1]; let v = Math.min(p[j]! + 1, c[j - 1]! + 1, p[j - 1]! + (same ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2]! + 1); c.push(v); if (v < low) low = v; } if (low > max) return 99; p2 = p; p = c; }
  return p[b.length]!;
}
const letters = (w: string) => [...w].sort().join('');
export function suggest(raw: string, n = 5): string[] {
  if (!rank) return []; const w = norm(raw), max = w.length < 4 ? 1 : 2, out: [number, string][] = [], ls = letters(w);
  for (const [c, t] of rank) { if (Math.abs(c.length - w.length) > max) continue; const d = dist(w, c, max); if (d > max) continue; out.push([d * 3 + t * 1.1 + (c[0] === w[0] ? 0 : 1.5) + (c[c.length - 1] === w[w.length - 1] ? 0 : .5) - (letters(c) === ls ? 1.5 : 0) - (c.length >= w.length ? .3 : 0), c]); }
  const two: string[] = []; for (let i = 1; i < w.length; i++) { const a = w.slice(0, i), b = w.slice(i); if ((a.length > 1 || a === 'a') && b.length > 1 && rank.get(a.length > 1 ? a : 'an')! < 1 && rank.get(b)! < 1) two.push(`${a} ${b}`); }
  const up = /^[A-Z]/.test(raw); return [...new Set([...out.sort((a, b) => a[0] - b[0]).map((x) => x[1]), ...two])].slice(0, n).map((x) => up ? x[0]!.toUpperCase() + x.slice(1) : x);
}

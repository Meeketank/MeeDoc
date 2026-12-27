import { FONT_ALIAS } from './page';
const SERIF = new Set(['cambria', 'times new roman', 'georgia', 'garamond', 'lora', 'merriweather', 'playfair display', 'caladea', 'tinos', 'crimson text', 'book antiqua', 'palatino linotype', 'eb garamond', 'libre baskerville', 'bitter', 'cinzel', 'noto serif devanagari']);
const MONO = new Set(['courier new', 'consolas', 'cousine', 'monospace', 'courier', 'fira code', 'jetbrains mono', 'space mono']);
/** CSS font-family value for a font name, with the bundled look-alike as the first fallback. */
export function fontStack(name: string): string {
  const n = name.trim(), k = n.toLowerCase(), alias = FONT_ALIAS[k];
  const q = (s: string) => (/^[\w-]+$/.test(s) ? s : `"${s.replace(/"/g, '')}"`);
  return [q(n), alias ? q(alias) : '', MONO.has(k) ? 'monospace' : SERIF.has(k) ? 'serif' : 'sans-serif'].filter(Boolean).join(', ');
}

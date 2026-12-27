// Plain-text style formats: Markdown, plain text, CSV, RTF.
import type { Block, Run } from './model';
import { plain } from './model';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- writers ----------
function mdRuns(runs: Run[]): string {
  return runs.map((r) => {
    if ('br' in r) return '  \n';
    if ('img' in r) return r.img.src.startsWith('data:') ? `![${r.img.alt}](${r.img.src})` : `![${r.img.alt}](${r.img.src})`;
    let t = r.t.replace(/([\\`*_{}[\]])/g, '\\$1');
    if (!t.trim()) return t;
    const lead = /^\s*/.exec(t)![0], trail = /\s*$/.exec(t)![0]; t = t.trim();
    if (r.code) t = '`' + r.t.trim() + '`';
    if (r.b) t = `**${t}**`; if (r.i) t = `*${t}*`; if (r.s) t = `~~${t}~~`;
    if (r.sup) t = `<sup>${t}</sup>`; if (r.sub) t = `<sub>${t}</sub>`; if (r.u) t = `<u>${t}</u>`;
    if (r.href) t = `[${t}](${r.href})`;
    return lead + t + trail;
  }).join('');
}
export function modelToMd(blocks: Block[]): string {
  const out: string[] = [];
  const one = (b: Block): string => {
    if (b.k === 'hr') return '---';
    if (b.k === 'pb') return '<div style="page-break-after: always"></div>';
    if (b.k === 'li') return `${'  '.repeat(b.level)}${b.checked !== undefined ? (b.ordered ? '1. ' : '- ') + (b.checked ? '[x] ' : '[ ] ') : b.ordered ? '1. ' : '- '}${mdRuns(b.runs)}`;
    if (b.k === 'table') {
      const rows = b.rows.map((r) => r.map((c) => c.blocks.map((x) => (x.k === 'p' || x.k === 'li' ? mdRuns(c.header ? x.runs.map((y) => ('t' in y ? { ...y, b: false } : y)) : x.runs) : '')).join(' ').replace(/\|/g, '\\|').replace(/\n/g, ' ')));
      const n = Math.max(...rows.map((r) => r.length));
      const pad = (r: string[]) => `| ${Array.from({ length: n }, (_, i) => r[i] ?? '').join(' | ')} |`;
      return [pad(rows[0]!), `| ${Array(n).fill('---').join(' | ')} |`, ...rows.slice(1).map(pad)].join('\n');
    }
    const t = mdRuns(b.runs);
    switch (b.style) {
      case 'title': return `# ${t}`; case 'subtitle': return `*${t}*`;
      case 'h1': return `# ${t}`; case 'h2': return `## ${t}`; case 'h3': return `### ${t}`; case 'h4': return `#### ${t}`; case 'h5': return `##### ${t}`; case 'h6': return `###### ${t}`;
      case 'quote': return `> ${t}`; case 'code': return '```\n' + plain(b.runs) + '\n```';
      default: return t;
    }
  };
  blocks.forEach((b, i) => { const prev = blocks[i - 1]; const tight = b.k === 'li' && prev?.k === 'li'; out.push((i && !tight ? '\n' : '') + one(b)); });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
export function modelToTxt(blocks: Block[]): string {
  const lines: string[] = []; let n = 0;
  for (const b of blocks) {
    if (b.k === 'hr') lines.push('----------------');
    else if (b.k === 'pb') lines.push('\f');
    else if (b.k === 'li') { if (b.ordered) n++; else n = 0; lines.push(`${'  '.repeat(b.level)}${b.checked !== undefined ? (b.checked ? '[x] ' : '[ ] ') : b.ordered ? `${n}. ` : '\u2022 '}${plain(b.runs)}`); continue; }
    else if (b.k === 'table') lines.push(b.rows.map((r) => r.map((c) => c.blocks.map((x) => (x.k === 'p' || x.k === 'li' ? plain(x.runs) : '')).join(' ')).join('\t')).join('\n'), '');
    else { lines.push(plain(b.runs), ''); }
    n = 0;
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
export function modelToCsv(blocks: Block[]): string {
  const t = blocks.find((b) => b.k === 'table'); if (!t || t.k !== 'table') return '';
  const q = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return '\ufeff' + t.rows.map((r) => r.map((c) => q(c.blocks.map((x) => (x.k === 'p' || x.k === 'li' ? plain(x.runs) : '')).join(' '))).join(',')).join('\r\n') + '\r\n';
}

const rtfT = (s: string) => Array.from(s).map((ch) => { const c = ch.codePointAt(0)!; if (ch === '\\' || ch === '{' || ch === '}') return '\\' + ch; if (ch === '\n') return '\\line '; if (ch === '\t') return '\\tab '; if (c < 128) return ch; const u = c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 0x3ff)] : [c]; return u.map((x) => `\\u${x > 32767 ? x - 65536 : x}?`).join(''); }).join('');
export function modelToRtf(blocks: Block[]): string {
  const fonts: string[] = ['Calibri'], colors: string[] = [];
  const f = (n: string) => { let i = fonts.indexOf(n); if (i < 0) { fonts.push(n); i = fonts.length - 1; } return i; };
  const c = (h: string) => { let i = colors.indexOf(h); if (i < 0) { colors.push(h); i = colors.length - 1; } return i + 1; };
  const runs = (rs: Run[]) => rs.map((r) => {
    if ('br' in r) return '\\line ';
    if ('img' in r) return '';
    let o = ''; if (r.font) o += `\\f${f(r.font)}`; if (r.size) o += `\\fs${Math.round(r.size * 2)}`; if (r.color) o += `\\cf${c(r.color)}`; if (r.bg) o += `\\highlight${c(r.bg)}`;
    if (r.b) o += '\\b'; if (r.i) o += '\\i'; if (r.u) o += '\\ul'; if (r.s) o += '\\strike'; if (r.sup) o += '\\super'; if (r.sub) o += '\\sub';
    const txt = rtfT(r.t);
    const body = r.href ? `{\\field{\\*\\fldinst HYPERLINK "${r.href.replace(/[\\{}"]/g, '')}"}{\\fldrslt ${txt}}}` : txt;
    return o ? `{${o} ${body}}` : body;
  }).join('');
  const al = (a?: string) => (a === 'center' ? '\\qc' : a === 'right' ? '\\qr' : a === 'justify' ? '\\qj' : '\\ql');
  let body = '';
  for (const b of blocks) {
    if (b.k === 'hr') body += '\\pard\\brdrb\\brdrs\\brdrw10\\par\n';
    else if (b.k === 'pb') body += '\\page\n';
    else if (b.k === 'table') {
      for (const row of b.rows) { body += '\\trowd'; row.forEach((_, i) => { body += `\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs\\cellx${(i + 1) * Math.floor(9000 / row.length)}`; }); body += ' '; for (const cell of row) body += `\\intbl ${cell.blocks.map((x) => (x.k === 'p' || x.k === 'li' ? runs(x.runs) : '')).join('\\line ')}\\cell `; body += '\\row\n'; }
      body += '\\pard\\par\n';
    } else if (b.k === 'li') body += `\\pard${al(b.align)}\\li${360 + b.level * 360}\\fi-360 ${b.checked !== undefined ? (b.checked ? '\\u9745? ' : '\\u9744? ') : b.ordered ? '\\bullet\\tab ' : '\\bullet\\tab '}${runs(b.runs)}\\par\n`;
    else {
      const sz: Record<string, string> = { title: '\\fs56\\b', subtitle: '\\fs30', h1: '\\fs40\\b', h2: '\\fs32\\b', h3: '\\fs28\\b', h4: '\\fs24\\b', h5: '\\fs22\\b', h6: '\\fs22\\b', quote: '\\i', code: '\\f1' };
      body += `\\pard${al(b.align)}${b.indent ? `\\li${b.indent * 720}` : ''}${b.rtl ? '\\rtlpar' : ''} ${b.style && sz[b.style] ? `{${sz[b.style]} ${runs(b.runs)}}` : runs(b.runs)}\\par\n`;
    }
  }
  const ft = fonts.map((n, i) => `{\\f${i} ${n};}`).join('');
  const ct = colors.map((h) => `\\red${parseInt(h.slice(0, 2), 16)}\\green${parseInt(h.slice(2, 4), 16)}\\blue${parseInt(h.slice(4, 6), 16)};`).join('');
  return `{\\rtf1\\ansi\\deff0\\uc1{\\fonttbl${ft}}{\\colortbl;${ct}}\\fs22\n${body}}`;
}

// ---------- readers (to editor HTML) ----------
export const txtToHtml = (t: string) => t.replace(/\r\n?/g, '\n').split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>') || '<br>'}</p>`).join('');

export function csvToHtml(t: string): string {
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  const delim = (t.split('\n')[0]!.match(/;/g)?.length ?? 0) > (t.split('\n')[0]!.match(/,/g)?.length ?? 0) ? ';' : (t.split('\n')[0]!.includes('\t') ? '\t' : ',');
  t = t.replace(/^\ufeff/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); cur = ''; rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const n = Math.max(1, ...rows.map((r) => r.length));
  return `<table><tbody>${rows.filter((r) => r.some((c) => c !== '')).map((r, ri) => `<tr>${Array.from({ length: n }, (_, i) => `<${ri ? 'td' : 'th'}>${esc(r[i] ?? '')}</${ri ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</tbody></table><p><br></p>`;
}

const mdInline = (s: string): string => {
  const keep: string[] = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => `\u0001${keep.push(`<code>${esc(c)}</code>`) - 1}\u0001`);
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, a, u) => `<img alt="${a}" src="${u.replace(/&amp;/g, '&')}">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${u.replace(/&amp;/g, '&')}">${t}</a>`)
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<b><i>$1</i></b>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<b>$1</b>')
    .replace(/(^|[^\w*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/g, '$1<i>$2</i>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>').replace(/&lt;(sup|sub|u)&gt;(.*?)&lt;\/\1&gt;/g, '<$1>$2</$1>');
  return s.replace(/\\([\\`*_{}[\]()#+\-.!|])/g, '$1').replace(/\u0001(\d+)\u0001/g, (_, i) => keep[+i]!);
};
export function mdToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, '\n').split('\n'); let out = ''; let i = 0;
  const isTable = (a?: string, b?: string) => !!a && !!b && a.includes('|') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(b);
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i]!;
    if (!l.trim()) { i++; continue; }
    let m: RegExpExecArray | null;
    if (/^```/.test(l)) { const buf: string[] = []; i++; while (i < lines.length && !/^```/.test(lines[i]!)) buf.push(lines[i++]!); i++; out += `<pre><code>${esc(buf.join('\n'))}</code></pre>`; continue; }
    if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(l))) { out += `<h${m[1]!.length}>${mdInline(m[2]!)}</h${m[1]!.length}>`; i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out += '<hr>'; i++; continue; }
    if (isTable(l, lines[i + 1])) { const head = cells(l); i += 2; const body: string[][] = []; while (i < lines.length && lines[i]!.includes('|') && lines[i]!.trim()) body.push(cells(lines[i++]!)); out += `<table><tbody><tr>${head.map((c) => `<th>${mdInline(c)}</th>`).join('')}</tr>${body.map((r) => `<tr>${head.map((_, k) => `<td>${mdInline(r[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table><p><br></p>`; continue; }
    if (/^>\s?/.test(l)) { const buf: string[] = []; while (i < lines.length && /^>\s?/.test(lines[i]!)) buf.push(lines[i++]!.replace(/^>\s?/, '')); out += `<blockquote><p>${mdInline(buf.join(' '))}</p></blockquote>`; continue; }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      const stack: { tag: string; ind: number }[] = [];
      while (i < lines.length && (m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]!))) {
        const ind = m[1]!.length, tag = /\d/.test(m[2]!) ? 'ol' : 'ul';
        while (stack.length && ind < stack[stack.length - 1]!.ind) out += `</li></${stack.pop()!.tag}>`;
        const top = stack[stack.length - 1];
        if (top && ind === top.ind) out += '</li>'; else { stack.push({ tag, ind }); out += `<${tag}${tag === 'ul' && /^\[[ xX]\]/.test(m[3]!) ? ' class="cl"' : ''}>`; }
        const task = /^\[([ xX])\]\s+(.*)$/.exec(m[3]!);
        out += task ? `<li data-checked="${task[1] === ' ' ? 0 : 1}">${mdInline(task[2]!)}` : `<li>${mdInline(m[3]!)}`; i++;
      }
      while (stack.length) out += `</li></${stack.pop()!.tag}>`;
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+[.)])\s)/.test(lines[i]!) && !isTable(lines[i], lines[i + 1])) buf.push(lines[i++]!);
    out += `<p>${buf.map((x) => mdInline(x.replace(/\s{2,}$/, '<BR>'))).join('<br>').replace(/&lt;BR&gt;/g, '<br>')}</p>`;
  }
  return out;
}

export function rtfToHtml(rtf: string): string {
  const colors: string[] = [''], fonts = new Map<string, string>();
  const ct = /\{\\colortbl;?([^}]*)\}/.exec(rtf)?.[1] ?? '';
  for (const m of ct.matchAll(/\\red(\d+)\\green(\d+)\\blue(\d+);/g)) colors.push('#' + [m[1], m[2], m[3]].map((x) => (+x!).toString(16).padStart(2, '0')).join(''));
  for (const m of rtf.matchAll(/\{\\f(\d+)[^{};]*?\s([^;{}]+);\}/g)) fonts.set(m[1]!, m[2]!.trim());
  type St = { b: boolean; i: boolean; u: boolean; s: boolean; color: string; font: string; size: number; skip: boolean; sup: boolean; sub: boolean };
  let st: St = { b: false, i: false, u: false, s: false, color: '', font: '', size: 0, skip: false, sup: false, sub: false };
  const stack: St[] = []; let html = '', para = '', align = '', uc = 1, i = 0, depthSkip = 0;
  const flush = () => { flushRun(); html += `<p${align ? ` style="text-align: ${align}"` : ''}>${para || '<br>'}</p>`; para = ''; };
  let buf = '', bufSt: St | null = null;
  const same = (a: St, b: St) => a.b === b.b && a.i === b.i && a.u === b.u && a.s === b.s && a.color === b.color && a.font === b.font && a.size === b.size && a.sup === b.sup && a.sub === b.sub;
  const flushRun = () => { if (buf && bufSt) { const keep = st; st = bufSt; render(buf); st = keep; } buf = ''; bufSt = null; };
  const emit = (t: string) => { if (st.skip || !t) return; if (bufSt && !same(bufSt, st)) flushRun(); if (!bufSt) bufSt = { ...st }; buf += t; };
  const render = (t: string) => {
    let h = esc(t);
    if (st.b) h = `<b>${h}</b>`; if (st.i) h = `<i>${h}</i>`; if (st.u) h = `<u>${h}</u>`; if (st.s) h = `<s>${h}</s>`; if (st.sup) h = `<sup>${h}</sup>`; if (st.sub) h = `<sub>${h}</sub>`;
    const css = [st.color && `color: ${st.color}`, st.size && st.size !== 11 && `font-size: ${st.size}pt`, st.font && st.font !== 'Calibri' && `font-family: ${st.font}`].filter(Boolean).join('; ');
    para += css ? `<span style="${css}">${h}</span>` : h;
  };
  while (i < rtf.length) {
    const ch = rtf[i]!;
    if (ch === '{') { flushRun(); stack.push({ ...st }); if (/^\{\\\*|^\{\\(fonttbl|colortbl|stylesheet|info|pict|header|footer|fldinst)/.test(rtf.slice(i, i + 14))) { st.skip = true; depthSkip = stack.length; } i++; }
    else if (ch === '}') { flushRun(); st = stack.pop() ?? st; if (depthSkip > stack.length) depthSkip = 0; i++; }
    else if (ch === '\\') {
      const m = /^\\([a-z]+)(-?\d+)? ?/i.exec(rtf.slice(i, i + 40));
      if (m) {
        const w = m[1]!, n = m[2] === undefined ? undefined : +m[2]; i += m[0].length;
        if (w === 'par') { if (!st.skip) flush(); }
        else if (w === 'pard') align = '';
        else if (w === 'qc') align = 'center'; else if (w === 'qr') align = 'right'; else if (w === 'qj') align = 'justify'; else if (w === 'ql') align = '';
        else if (w === 'b') st.b = n !== 0; else if (w === 'i') st.i = n !== 0; else if (w === 'ul') st.u = n !== 0; else if (w === 'ulnone') st.u = false; else if (w === 'strike') st.s = n !== 0; else if (w === 'super') st.sup = true; else if (w === 'sub') st.sub = true; else if (w === 'nosupersub') { st.sup = false; st.sub = false; }
        else if (w === 'plain') { st = { ...st, b: false, i: false, u: false, s: false, sup: false, sub: false, color: '', size: 0 }; }
        else if (w === 'cf') st.color = colors[n ?? 0] ?? ''; else if (w === 'fs') st.size = n ? n / 2 : 0; else if (w === 'f') st.font = fonts.get(String(n)) ?? '';
        else if (w === 'tab') emit('\t'); else if (w === 'line') { if (!st.skip) { flushRun(); para += '<br>'; } } else if (w === 'page') { if (para) flush(); html += '<div class="pb"></div>'; }
        else if (w === 'bullet') emit('\u2022'); else if (w === 'endash') emit('\u2013'); else if (w === 'emdash') emit('\u2014'); else if (w === 'lquote') emit('\u2018'); else if (w === 'rquote') emit('\u2019'); else if (w === 'ldblquote') emit('\u201c'); else if (w === 'rdblquote') emit('\u201d');
        else if (w === 'uc') uc = n ?? 1;
        else if (w === 'u') { let cp = n ?? 0; if (cp < 0) cp += 65536; emit(String.fromCharCode(cp)); i += uc; if (rtf[i - uc] === '\\') i -= uc; }
      } else {
        const nx = rtf[i + 1];
        if (nx === "'") { emit(String.fromCharCode(parseInt(rtf.slice(i + 2, i + 4), 16))); i += 4; }
        else if (nx === '\\' || nx === '{' || nx === '}') { emit(nx); i += 2; }
        else if (nx === '~') { emit('\u00a0'); i += 2; } else i += 2;
      }
    } else if (ch === '\n' || ch === '\r') i++;
    else { let j = i; while (j < rtf.length && !'\\{}\n\r'.includes(rtf[j]!)) j++; emit(rtf.slice(i, j)); i = j; }
  }
  void depthSkip;
  flushRun();
  if (para) flush();
  return html;
}

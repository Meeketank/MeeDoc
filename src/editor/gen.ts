// Generators: equations (LaTeX-style to MathML), shapes and charts (SVG pictures).
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const GREEK: Record<string, string> = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', Pi: 'Π', Phi: 'Φ', Theta: 'Θ' };
const OPS: Record<string, string> = { times: '×', cdot: '·', pm: '±', leq: '≤', geq: '≥', neq: '≠', approx: '≈', infty: '∞', rightarrow: '→', leftarrow: '←', sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇', in: '∈', forall: '∀', exists: '∃', div: '÷', degree: '°', ldots: '…' };

/** Small LaTeX subset: \frac{a}{b}, \sqrt{x}, x^2, x_i, Greek letters and common symbols. */
export function latexToMathml(src: string): string {
  let i = 0;
  const group = (): string => {
    if (src[i] === '{') { i++; const out = seq('}'); i++; return `<mrow>${out}</mrow>`; }
    return atom();
  };
  const atom = (): string => {
    const c = src[i++];
    if (c === undefined) return '<mrow/>';
    if (c === '\\') {
      let n = ''; while (i < src.length && /[a-zA-Z]/.test(src[i]!)) n += src[i++];
      if (!n) { const s = src[i++] ?? ''; return `<mo>${esc(s)}</mo>`; }
      if (n === 'frac') { const a = group(), b = group(); return `<mfrac>${a}${b}</mfrac>`; }
      if (n === 'sqrt') return `<msqrt>${group()}</msqrt>`;
      if (n === 'text' && src[i] === '{') { const e = src.indexOf('}', i); const t = src.slice(i + 1, e < 0 ? src.length : e); i = e < 0 ? src.length : e + 1; return `<mtext>${esc(t)}</mtext>`; }
      if (GREEK[n]) return `<mi>${GREEK[n]}</mi>`;
      if (OPS[n]) return `<mo>${OPS[n]}</mo>`;
      return `<mi>${esc(n)}</mi>`;
    }
    if (/\d/.test(c)) { let n = c; while (/[\d.]/.test(src[i] ?? '')) n += src[i++]; return `<mn>${n}</mn>`; }
    if (/[a-zA-Z]/.test(c)) return `<mi>${c}</mi>`;
    if (c === ' ') return '';
    return `<mo>${esc(c)}</mo>`;
  };
  const seq = (end?: string): string => {
    let out = '';
    while (i < src.length && src[i] !== end) {
      let a = group();
      for (;;) {
        while (src[i] === ' ') i++;
        if (src[i] === '^') { i++; const p = group(); a = `<msup>${a}${p}</msup>`; }
        else if (src[i] === '_') { i++; const b = group(); a = a.startsWith('<msup>') ? a : `<msub>${a}${b}</msub>`; }
        else break;
      }
      out += a;
    }
    return out;
  };
  return `<math display="inline"><mrow>${seq()}</mrow></math>`;
}
export const equationHtml = (src: string) => `<span class="eq" contenteditable="false" data-t="${esc(src).replace(/"/g, '&quot;')}">${latexToMathml(src)}</span>&nbsp;`;

export const SHAPES: { id: string; name: string; svg: (fill: string, stroke: string) => string }[] = [
  { id: 'rect', name: 'Rectangle', svg: (f, s) => `<rect x="4" y="4" width="112" height="72" fill="${f}" stroke="${s}" stroke-width="3"/>` },
  { id: 'round', name: 'Rounded', svg: (f, s) => `<rect x="4" y="4" width="112" height="72" rx="18" fill="${f}" stroke="${s}" stroke-width="3"/>` },
  { id: 'ellipse', name: 'Ellipse', svg: (f, s) => `<ellipse cx="60" cy="40" rx="56" ry="36" fill="${f}" stroke="${s}" stroke-width="3"/>` },
  { id: 'triangle', name: 'Triangle', svg: (f, s) => `<path d="M60 5 115 75H5z" fill="${f}" stroke="${s}" stroke-width="3" stroke-linejoin="round"/>` },
  { id: 'star', name: 'Star', svg: (f, s) => `<path d="m60 4 14 28 31 4-23 22 6 31-28-15-28 15 6-31-23-22 31-4z" fill="${f}" stroke="${s}" stroke-width="3" stroke-linejoin="round"/>` },
  { id: 'arrow', name: 'Arrow', svg: (f, s) => `<path d="M6 28h66V10l42 30-42 30V52H6z" fill="${f}" stroke="${s}" stroke-width="3" stroke-linejoin="round"/>` },
  { id: 'heart', name: 'Heart', svg: (f, s) => `<path d="M60 74C20 48 8 32 14 18 22 2 48 6 60 24 72 6 98 2 106 18c6 14-6 30-46 56z" fill="${f}" stroke="${s}" stroke-width="3" stroke-linejoin="round"/>` },
  { id: 'bubble', name: 'Speech', svg: (f, s) => `<path d="M10 6h100a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H44L24 76V62H10a6 6 0 0 1-6-6V12a6 6 0 0 1 6-6z" fill="${f}" stroke="${s}" stroke-width="3" stroke-linejoin="round"/>` },
  { id: 'line', name: 'Line', svg: (_f, s) => `<path d="M6 40h108" stroke="${s}" stroke-width="4" stroke-linecap="round"/>` },
  { id: 'diamond', name: 'Diamond', svg: (f, s) => `<path d="M60 4 116 40 60 76 4 40z" fill="${f}" stroke="${s}" stroke-width="3" stroke-linejoin="round"/>` },
];

const P = (id: string, name: string, d: string, extra = ''): { id: string; name: string; svg: (fill: string, stroke: string) => string } => ({ id, name, svg: (f, s) => `<path d="${d}" fill="${f}" stroke="${s}" stroke-width="3" stroke-linejoin="round" ${extra}/>` });
SHAPES.push(
  P('pentagon', 'Pentagon', 'M60 4 116 32 94 76H26L4 32z'), P('hexagon', 'Hexagon', 'M30 4h60l28 36-28 36H30L2 40z'), P('octagon', 'Octagon', 'M36 4h48l32 32v8L84 76H36L4 44v-8z'),
  P('plus', 'Plus', 'M44 4h32v26h38v20H76v26H44V50H6V30h38z'), P('cross', 'Cross', 'M30 4 60 30 90 4l26 26-26 30 26 20-26 0-30-26-30 26H4l26-20L4 30z'),
  P('parallel', 'Parallelogram', 'M30 6h86L90 74H4z'), P('trapezoid', 'Trapezoid', 'M30 6h60l28 68H2z'), P('rtriangle', 'Right triangle', 'M6 6v68h108z'),
  P('chevron', 'Chevron', 'M6 6h62l46 34-46 34H6l46-34z'), P('pentarrow', 'Pentagon arrow', 'M6 14h72l36 26-36 26H6z'),
  P('uarrow', 'Up arrow', 'M60 4 100 40H76v36H44V40H20z'), P('darrow', 'Down arrow', 'M60 76 20 40h24V4h32v36h24z'), P('larrow', 'Left arrow', 'M114 28H48V10L6 40l42 30V52h66z'),
  P('lrarrow', 'Two-way arrow', 'M4 40 32 12v16h56V12l28 28-28 28V52H32v16z'), P('uturn', 'Bent arrow', 'M10 76V36q0-26 28-26h50V0l28 20-28 20V30H38q-8 0-8 8v38z'),
  P('lightning', 'Lightning', 'M70 2 18 46h34L40 78 102 30H66z'), P('moon', 'Moon', 'M74 4A36 36 0 1 0 108 62 44 44 0 0 1 74 4z'),
  P('cloud', 'Cloud', 'M28 66a20 20 0 0 1-2-40 26 26 0 0 1 48-8 22 22 0 0 1 24 16 18 18 0 0 1-2 32z'), P('check', 'Tick', 'M8 42l14-14 20 20L98 6l14 14-70 70z'),
  P('banner', 'Ribbon', 'M2 14h116l-18 24 18 24H2l18-24z'), P('callout', 'Rounded callout', 'M16 6h88a12 12 0 0 1 12 12v32a12 12 0 0 1-12 12H72L52 78V62H16A12 12 0 0 1 4 50V18A12 12 0 0 1 16 6z'),
  P('star6', 'Six-point star', 'M60 2 76 26l28-2-12 26 12 26-28-2L60 78 44 54l-28 2 12-26-12-26 28 2z'),
  P('burst', 'Burst', 'm60 2 10 16 18-8 2 20 20 2-8 18 16 10-16 10 8 18-20 2-2 20-18-8-10 16-10-16-18 8-2-20-20-2 8-18L2 40l16-10-8-18 20-2 2-20 18 8z'),
  P('donut', 'Ring', 'M60 4a36 36 0 1 0 .1 0zm0 20a16 16 0 1 1-.1 0z', 'fill-rule="evenodd"'), P('semi', 'Half circle', 'M4 70a56 56 0 0 1 112 0z'), P('drop', 'Drop', 'M60 4C40 30 24 44 24 58a36 24 0 0 0 72 0C96 44 80 30 60 4z'),
);
export const shapeUri = (id: string, fill: string, stroke: string) => {
  const sh = SHAPES.find((x) => x.id === id) ?? SHAPES[0]!;
  return 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" width="240" height="160">${sh.svg(fill, stroke)}</svg>`);
};

export type ChartKind = 'bar' | 'column' | 'line' | 'pie';
const CH = ['#2563eb', '#f59f00', '#2f9e44', '#e03131', '#6741d9', '#0c8599', '#c2255c', '#f76707'];
/** Draws a chart from a table: first column are labels, other columns are series. Returns an SVG data URI. */
export function chartUri(kind: ChartKind, labels: string[], series: { name: string; v: number[] }[], title: string, dark = false): string {
  const W = 640, H = 360, fg = dark ? '#e2e8f0' : '#1f2937', grid = dark ? '#334155' : '#e5e7eb';
  const t = `<text x="${W / 2}" y="26" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="18" font-weight="700" fill="${fg}">${esc(title)}</text>`;
  let body = '';
  const L = 56, R = W - 20, T = 50, B = H - 70;
  if (kind === 'pie') {
    const vals = series[0]?.v.map((v) => Math.max(0, v)) ?? [], tot = vals.reduce((a, b) => a + b, 0) || 1; let a0 = -Math.PI / 2;
    const cx = 220, cy = 200, r = 120;
    vals.forEach((v, k) => { const a1 = a0 + (v / tot) * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0; body += v / tot > 0.9999 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${CH[k % 8]}"/>` : `<path d="M${cx} ${cy}L${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)}A${r} ${r} 0 ${big} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}z" fill="${CH[k % 8]}" stroke="#fff" stroke-width="2"/>`; a0 = a1; });
    labels.forEach((l, k) => { body += `<rect x="400" y="${70 + k * 24}" width="14" height="14" rx="3" fill="${CH[k % 8]}"/><text x="422" y="${82 + k * 24}" font-family="Inter,Arial,sans-serif" font-size="13" fill="${fg}">${esc(l)} (${Math.round(((vals[k] ?? 0) / tot) * 100)}%)</text>`; });
  } else {
    const all = series.flatMap((s) => s.v), max = Math.max(1, ...all), min = Math.min(0, ...all), span = max - min || 1;
    const y = (v: number) => B - ((v - min) / span) * (B - T);
    for (let g = 0; g <= 4; g++) { const v = min + (span * g) / 4, yy = y(v); body += `<line x1="${L}" x2="${R}" y1="${yy}" y2="${yy}" stroke="${grid}"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-family="Inter,Arial,sans-serif" font-size="11" fill="${fg}">${+v.toFixed(2)}</text>`; }
    const n = labels.length || 1, band = (R - L) / n;
    labels.forEach((l, k) => { body += `<text x="${L + band * (k + 0.5)}" y="${B + 18}" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="11" fill="${fg}">${esc(l.slice(0, 14))}</text>`; });
    if (kind === 'line') series.forEach((s, si) => { const pts = s.v.map((v, k) => `${L + band * (k + 0.5)},${y(v)}`); body += `<polyline points="${pts.join(' ')}" fill="none" stroke="${CH[si % 8]}" stroke-width="3" stroke-linejoin="round"/>` + pts.map((p) => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="4" fill="${CH[si % 8]}"/>`).join(''); });
    else { const bw = (band * 0.7) / series.length; series.forEach((s, si) => s.v.forEach((v, k) => { const x = L + band * k + band * 0.15 + si * bw; body += `<rect x="${x}" y="${Math.min(y(v), y(0))}" width="${bw - 2}" height="${Math.abs(y(0) - y(v))}" rx="3" fill="${CH[si % 8]}"/>`; })); }
    if (series.length > 1) series.forEach((s, si) => { body += `<rect x="${L + si * 110}" y="${H - 28}" width="12" height="12" rx="3" fill="${CH[si % 8]}"/><text x="${L + si * 110 + 18}" y="${H - 18}" font-family="Inter,Arial,sans-serif" font-size="12" fill="${fg}">${esc(s.name.slice(0, 12))}</text>`; });
  }
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${dark ? '#0f172a' : '#ffffff'}" rx="10"/>${t}${body}</svg>`)));
}

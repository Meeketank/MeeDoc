// Equations: the editor's MathML to Word's own equation markup (OMML), and back when a Word file is opened.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const BIG = /^[\u2211\u220f\u222b\u222c\u222e\u22c3\u22c2]$/;

export function mathToOmml(m: Element): string {
  const all = (e: Element) => Array.from(e.children).map(one).join('');
  const part = (e: Element | undefined, tag: string) => `<m:${tag}>${e ? one(e) : ''}</m:${tag}>`;
  const one = (e: Element): string => {
    const [a, b, c] = Array.from(e.children), n = e.localName;
    if (n === 'mfrac') return `<m:f>${part(a, 'num')}${part(b, 'den')}</m:f>`;
    if (n === 'msqrt') return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${all(e)}</m:e></m:rad>`;
    if (n === 'mroot') return `<m:rad>${part(b, 'deg')}${part(a, 'e')}</m:rad>`;
    if ((n === 'msubsup' || n === 'munderover' || n === 'munder' || n === 'msub' || n === 'msup' || n === 'mover') && a && BIG.test(a.textContent!.trim())) {
      const lo = n === 'msup' || n === 'mover' ? undefined : b, hi = n === 'msup' || n === 'mover' ? b : c;
      return `<m:nary><m:naryPr><m:chr m:val="${a.textContent!.trim()}"/>${lo ? '' : '<m:subHide m:val="1"/>'}${hi ? '' : '<m:supHide m:val="1"/>'}</m:naryPr>${part(lo, 'sub')}${part(hi, 'sup')}<m:e/></m:nary>`;
    }
    if (n === 'msup' || n === 'mover') return `<m:sSup>${part(a, 'e')}${part(b, 'sup')}</m:sSup>`;
    if (n === 'msub' || n === 'munder') return `<m:sSub>${part(a, 'e')}${part(b, 'sub')}</m:sSub>`;
    if (n === 'msubsup' || n === 'munderover') return `<m:sSubSup>${part(a, 'e')}${part(b, 'sub')}${part(c, 'sup')}</m:sSubSup>`;
    if (e.children.length) return all(e);
    const t = e.textContent ?? ''; return t ? `<m:r><m:t xml:space="preserve">${esc(t)}</m:t></m:r>` : '';
  };
  return `<m:oMath>${all(m)}</m:oMath>`;
}

export function ommlToMath(o: Element): string {
  const kid = (e: Element, n: string) => Array.from(e.children).find((c) => c.localName === n);
  const row = (e: Element | undefined): string => `<mrow>${e ? Array.from(e.children).map(one).join('') : ''}</mrow>`;
  const val = (e: Element | undefined) => (e ? Array.from(e.attributes).find((a) => a.localName === 'val')?.value : undefined);
  const one = (e: Element): string => {
    const k = (n: string) => row(kid(e, n));
    switch (e.localName) {
      case 'r': { const t = Array.from(e.children).filter((c) => c.localName === 't').map((c) => c.textContent).join(''); return (t.match(/[\d.,]+|[\p{L}]|\s+|[^\s]/gu) ?? []).map((x) => (/^\s/.test(x) ? '' : /^[\d.,]+$/.test(x) ? `<mn>${esc(x)}</mn>` : /^\p{L}$/u.test(x) ? `<mi>${esc(x)}</mi>` : `<mo>${esc(x)}</mo>`)).join(''); }
      case 'f': return `<mfrac>${k('num')}${k('den')}</mfrac>`;
      case 'rad': return kid(e, 'deg')?.children.length ? `<mroot>${k('e')}${k('deg')}</mroot>` : `<msqrt>${k('e')}</msqrt>`;
      case 'sSup': return `<msup>${k('e')}${k('sup')}</msup>`;
      case 'sSub': return `<msub>${k('e')}${k('sub')}</msub>`;
      case 'sSubSup': return `<msubsup>${k('e')}${k('sub')}${k('sup')}</msubsup>`;
      case 'nary': return `<munderover><mo>${esc(val(kid(kid(e, 'naryPr') ?? e, 'chr')) ?? '\u222b')}</mo>${k('sub')}${k('sup')}</munderover>${k('e')}`;
      case 'd': { const p = kid(e, 'dPr') ?? e; return `<mo>${esc(val(kid(p, 'begChr')) ?? '(')}</mo>${Array.from(e.children).filter((c) => c.localName === 'e').map(row).join('<mo>,</mo>')}<mo>${esc(val(kid(p, 'endChr')) ?? ')')}</mo>`; }
      case 'ctrlPr': return '';
      default: return /Pr$/.test(e.localName) ? '' : Array.from(e.children).map(one).join('');
    }
  };
  return `<math display="inline"><mrow>${Array.from(o.children).map(one).join('')}</mrow></math>`;
}
/** MathML back to the LaTeX the equation window understands, so an opened equation can still be edited. */
export function mathToTex(e: Element): string {
  const k = Array.from(e.children).map(mathToTex), all = () => k.join(' '), g = (i: number) => `{${k[i] ?? ''}}`;
  switch (e.localName) {
    case 'mfrac': return `\\frac${g(0)}${g(1)}`;
    case 'msqrt': return `\\sqrt{${all()}}`;
    case 'mroot': return `\\sqrt[${k[1]}]${g(0)}`;
    case 'msup': return `${k[0]}^${g(1)}`;
    case 'msub': return `${k[0]}_${g(1)}`;
    case 'msubsup': case 'munderover': return `${k[0]}_${g(1)}^${g(2)}`;
    default: return e.children.length ? all() : (e.textContent ?? '');
  }
}

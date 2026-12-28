// Every document that enters the editor (opened .meedoc, imported file, pasted text, Drive copy) goes through here.
// Allow-list only: unknown tags are unwrapped, unknown attributes and risky style values are dropped.
const TAGS = new Set('p div span br b strong i em u s strike del ins sub sup a h1 h2 h3 h4 h5 h6 ul ol li table thead tbody tfoot tr td th colgroup col caption img blockquote pre code hr figure figcaption mark small abbr cite q kbd samp var dl dt dd math mi mo mn mrow mfrac msqrt mroot msup msub msubsup mover munder munderover mtext mspace mtable mtr mtd mfenced semantics'.split(' '));
const DROP = new Set('script style iframe object embed link meta base form input button textarea select svg canvas video audio source template noscript title head'.split(' '));
const ATTRS = new Set(['id', 'href', 'src', 'alt', 'title', 'width', 'height', 'colspan', 'rowspan', 'start', 'type', 'dir', 'lang', 'align', 'valign', 'class', 'style', 'data-id', 'data-mee-app', 'data-mee-src', 'data-mee-at', 'data-checked', 'data-by', 'data-t', 'data-n', 'data-w', 'data-shape', 'data-fn', 'data-toc', 'data-new', 'open', 'display', 'mathvariant', 'stretchy']);
const CLASSES = new Set(['pb', 'cl', 'done', 'cm', 'fn', 'toc', 'eq', 'caption', 'fl', 'fr', 'fc', 'ph', 'callout', 'tblock', 'dc', 'ct', 'bib', 'tpn']);
const STYLE_OK = new Set(['color', 'background-color', 'background', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'text-align', 'line-height', 'margin', 'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'padding', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom', 'text-indent', 'width', 'height', 'max-width', 'border', 'border-left', 'border-right', 'border-top', 'border-bottom', 'border-color', 'border-style', 'border-width', 'border-radius', 'border-collapse', 'vertical-align', 'float', 'letter-spacing', 'text-transform', 'list-style-type', 'columns', 'column-count', 'opacity', 'transform', 'display', 'box-shadow', 'font-variant', 'word-spacing', 'direction', 'text-shadow', 'background-clip', '-webkit-background-clip', '-webkit-text-fill-color', '-webkit-text-stroke', 'text-decoration-style', 'text-decoration-color', 'font-variant-caps', 'background-image', 'border-left-color', 'border-top-color']);
const BAD_VALUE = /url\s*\(|(?<!gradient)\bimage-set\b|expression|javascript:|@import|behavior|-moz-binding|\\|<|>/i;
const SAFE_URL = /^(https?:|mailto:|tel:|#|\/(?!\/))/i;
const SAFE_IMG = /^(https:|data:image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml);base64,|blob:)/i;

function cleanStyle(v: string): string {
  const out: string[] = [];
  for (const part of v.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase(), val = part.slice(i + 1).trim();
    if (!STYLE_OK.has(k) || !val || BAD_VALUE.test(val)) continue;
    if (k === 'display' && !/^(block|inline|inline-block|none|table|table-cell|list-item)$/.test(val)) continue;
    out.push(`${k}: ${val}`);
  }
  return out.join('; ');
}

function walk(node: Node, doc: Document) {
  for (const c of Array.from(node.childNodes)) {
    if (c.nodeType === 8) { c.remove(); continue; }
    if (c.nodeType !== 1) continue;
    const el = c as Element, tag = el.tagName.toLowerCase();
    if (DROP.has(tag)) { el.remove(); continue; }
    if (!TAGS.has(tag)) { walk(el, doc); el.replaceWith(...Array.from(el.childNodes)); continue; }
    for (const a of Array.from(el.attributes)) {
      const n = a.name.toLowerCase();
      if (!ATTRS.has(n)) { el.removeAttribute(a.name); continue; }
      if (n === 'id') { if (!/^[hx][0-9a-z]{4,12}$/.test(a.value)) el.removeAttribute('id'); } // only the link targets MeeDoc makes itself
      else if (n === 'style') { const s = cleanStyle(a.value); if (s) el.setAttribute('style', s); else el.removeAttribute('style'); }
      else if (n === 'href' && !SAFE_URL.test(a.value.trim())) el.removeAttribute('href');
      else if (n === 'src' && !SAFE_IMG.test(a.value.trim())) el.remove();
      else if (n === 'class') { const k = a.value.split(/\s+/).filter((x) => CLASSES.has(x)).join(' '); if (k) el.setAttribute('class', k); else el.removeAttribute('class'); }
      else if (n === 'width' || n === 'height' || n === 'colspan' || n === 'rowspan' || n === 'start') { if (!/^\d{1,5}(\.\d+)?%?$/.test(a.value.trim())) el.removeAttribute(a.name); }
    }
    if (tag === 'a') { el.setAttribute('rel', 'noopener noreferrer'); el.setAttribute('target', '_blank'); }
    walk(el, doc);
  }
}

export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  walk(doc.body, doc);
  return doc.body.innerHTML;
}

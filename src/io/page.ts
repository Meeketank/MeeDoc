export type PageSetup = {
  size: 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal' | 'Tabloid'; landscape: boolean;
  margin: { t: number; r: number; b: number; l: number }; // centimetres
  cols: number; color: string; header: string; footer: string; watermark: string; pageNumbers: boolean; border: boolean;
  font: string; fontSize: number; lineHeight: number; paraGap: number; // pt, multiple, pt after each paragraph
  rtl: boolean; lang: string; headFont: string; accent: string; firstPlain?: boolean; // no header or footer on the first page; heading font and accent colour from the chosen theme
};
export const SIZES: Record<PageSetup['size'], [number, number]> = { A4: [21, 29.7], A3: [29.7, 42], A5: [14.8, 21], Letter: [21.59, 27.94], Legal: [21.59, 35.56], Tabloid: [27.94, 43.18] };
export const DEFAULT_PAGE: PageSetup = { size: 'A4', landscape: false, margin: { t: 2.54, r: 2.54, b: 2.54, l: 2.54 }, cols: 1, color: '#ffffff', header: '', footer: '', watermark: '', pageNumbers: false, border: false, font: 'Calibri', fontSize: 11, lineHeight: 1.15, paraGap: 8, rtl: false, lang: 'en', headFont: '', accent: '' };
export const pageDims = (p: PageSetup): [number, number] => { const [w, h] = SIZES[p.size]; return p.landscape ? [h, w] : [w, h]; };
/** Fonts Word documents ask for, mapped to the metric-compatible fonts bundled with MeeDoc (same line breaks and page count). */
export const FONT_ALIAS: Record<string, string> = { calibri: 'Carlito', cambria: 'Caladea', 'times new roman': 'Tinos', arial: 'Arimo', 'courier new': 'Cousine', helvetica: 'Arimo', 'segoe ui': 'Inter Variable', inter: 'Inter Variable', 'trebuchet ms': 'Nunito', tahoma: 'Open Sans', consolas: 'Cousine', verdana: 'Open Sans', georgia: 'Lora', garamond: 'Crimson Text' };
export const fillTokens = (s: string, title: string) => s.replace(/\{title\}/g, title).replace(/\{date\}/g, new Date().toLocaleDateString());

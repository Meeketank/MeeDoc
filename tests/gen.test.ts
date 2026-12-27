import { expect, it } from 'vitest';
import { latexToMathml, chartUri } from '../src/editor/gen';
it('latex to mathml', () => {
  expect(latexToMathml('x^2+\\frac{a}{b}')).toContain('<msup><mi>x</mi><mn>2</mn></msup>');
  expect(latexToMathml('\\frac{a}{b}')).toContain('<mfrac>');
  expect(latexToMathml('\\sqrt{x}+\\alpha')).toContain('<msqrt>');
  expect(latexToMathml('\\text{hi there}')).toContain('<mtext>hi there</mtext>');
});
it('chart makes svg', () => { expect(chartUri('pie', ['a', 'b'], [{ name: 's', v: [1, 3] }], 'T')).toMatch(/^data:image\/svg\+xml;base64,/); });

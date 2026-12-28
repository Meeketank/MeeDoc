// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { checkText, compareHtml, fillFields, mergeAll, readList } from '../src/editor/tools';

describe('mail merge', () => {
  it('reads csv and spreadsheet cells, and fills safely', () => {
    const l = readList('Name,City\n"Rao, Asha",Pune\nBob,<b>Goa</b>\n')!;
    expect(l).toEqual({ cols: ['Name', 'City'], rows: [['Rao, Asha', 'Pune'], ['Bob', '<b>Goa</b>']] });
    expect(readList('Name\tCity\nA\tB')).toEqual({ cols: ['Name', 'City'], rows: [['A', 'B']] });
    expect(fillFields('<p>\u00abname\u00bb \u00abCity\u00bb \u00abOther\u00bb</p>', l, l.rows[1]!)).toBe('<p>Bob &lt;b&gt;Goa&lt;/b&gt; \u00abOther\u00bb</p>');
    expect(mergeAll('<p>\u00abName\u00bb</p>', l).split('class="pb"')).toHaveLength(2);
    expect(readList('only one line')).toBeNull();
  });
});
describe('compare', () => {
  const strip = (h: string, drop: string) => { const d = new DOMParser().parseFromString(h, 'text/html'); d.querySelectorAll(drop).forEach((x) => x.remove()); return Array.from(d.body.children).map((x) => x.textContent).filter(Boolean); };
  it('gives back either version when changes are dropped', () => {
    const a = '<h1>Plan</h1><p>We meet on Monday at ten.</p><p>Old paragraph entirely.</p><p>End.</p>', b = '<h1>Plan</h1><p>We meet on Tuesday at ten sharp.</p><p>End.</p><p>Brand new closing words.</p>';
    const c = compareHtml(a, b, 'Me');
    expect(strip(c, 'ins')).toEqual(['Plan', 'We meet on Monday at ten.', 'Old paragraph entirely.', 'End.']);
    expect(strip(c, 'del')).toEqual(['Plan', 'We meet on Tuesday at ten sharp.', 'End.', 'Brand new closing words.']);
    expect(compareHtml(a, a, 'Me')).not.toContain('<ins');
  });
});
describe('writing check', () => {
  const fix = (t: string) => { let s = t; for (const i of checkText(t).reverse()) if (i.fix !== undefined) s = s.slice(0, i.at) + i.fix + s.slice(i.end); return s; };
  it('fixes common slips', () => {
    expect(fix('Teh the cat  sat , and i left. it was a hour.')).toBe('The the cat sat, and I left. It was an hour.');
    expect(fix('We we recieve a email in order to win.')).toBe('We receive an email to win.');
  });
  it('leaves correct text alone', () => { expect(checkText('She had had a useful hour, e.g. an honest talk with a user. Is a university an option? I think so.')).toEqual([]); });
});

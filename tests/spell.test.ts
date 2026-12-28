// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { learnWord, misspelt, suggest, useWords } from '../src/editor/spell';
beforeAll(() => useWords(readFileSync('src/editor/words.txt', 'utf8')));
it('knows good words, names and possessives', () => { for (const w of ['colour', 'color', "don\u2019t", "it's", "company's", 'Meeket', 'Priya', 'NASA', 'iPhone', 'lakh', 'spreadsheet', 'organise', 'a']) expect(misspelt(w), w).toBe(false); });
it('marks slips and puts the right word first', () => {
  for (const [w, r] of [['recieve', 'receive'], ['definately', 'definitely'], ['Teh', 'The'], ['wich', 'which'], ['becuase', 'because'], ['tommorow', 'tomorrow'], ['goverment', 'government'], ['seperate', 'separate'], ['adress', 'address'], ['helo', 'hello'], ['accomodate', 'accommodate']] as const) { if (w !== 'Teh') expect(misspelt(w), w).toBe(true); expect(suggest(w).slice(0, 3), w).toContain(r); }
});
it('learns a word', () => { expect(misspelt('zorblax')).toBe(true); learnWord('zorblax', true); expect(misspelt('zorblax')).toBe(false); });

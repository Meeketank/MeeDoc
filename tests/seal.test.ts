// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isSealed, seal, unseal } from '../src/meeseal';
import { openDoc, sealDoc, toFile } from '../src/meedocfile';
import { newDoc } from '../src/store';

describe('sealed .meedoc', () => {
  it('round trips and is unreadable as text', async () => {
    const d = newDoc('Secret plan', '<p>hello world</p>');
    const b = await sealDoc(d);
    expect(isSealed(b)).toBe(true);
    expect(new TextDecoder().decode(b)).not.toContain('hello world');
    expect((await openDoc(b)).html).toContain('hello world');
  });
  it('still opens plain old files, including .meeword', async () => {
    const d = newDoc('Old', '<p>old text</p>');
    expect((await openDoc(new TextEncoder().encode(toFile(d)))).html).toContain('old text');
    const w = JSON.parse(toFile(d)); w.format = 'meeword';
    expect((await openDoc(new TextEncoder().encode(JSON.stringify(w)))).title).toBe('Old');
  });
  it('detects damage', async () => {
    const b = await seal(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])); b[b.length - 1] ^= 1;
    await expect(unseal(b)).rejects.toThrow(/damaged/);
  });
});

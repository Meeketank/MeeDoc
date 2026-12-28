// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { htmlToModel } from '../src/io/model';
import { sanitizeHtml } from '../src/io/sanitize';
import { modelToDocx } from '../src/io/docx';

const SAMPLE = `<h1>Quarterly report</h1><p style="text-align:center">Hello <b>bold</b> <i>italic</i> <u>under</u> <span style="color:#ff0000;font-size:16pt;font-family:Georgia">red big</span> <a href="https://meeket.in">link</a></p>
<ul><li>one</li><li>two<ul><li>nested</li></ul></li></ul><ol><li>first</li><li>second</li></ol>
<table><tbody><tr><th>Name</th><th>Qty</th></tr><tr><td style="background-color:#ffeeaa">A</td><td>3</td></tr></tbody></table><div class="pb"></div><p>After break<sup>2</sup></p><hr><blockquote><p>quoted</p></blockquote>`;

describe('sanitize', () => {
  it('drops scripts, handlers, js urls and risky styles', () => {
    const out = sanitizeHtml('<p onclick="x()" style="color:red;background:url(http://e/x);position:fixed">a<script>alert(1)</script><a href="javascript:alert(1)">l</a><img src="http://e/x.png" onerror="y()"></p><iframe src=x></iframe>');
    expect(out).not.toMatch(/script|onclick|onerror|javascript|iframe|url\(|position/);
    expect(out).toContain('color: red');
  });
});
describe('model', () => {
  it('reads blocks and formatting', () => {
    const m = htmlToModel(SAMPLE);
    expect(m[0]).toMatchObject({ k: 'p', style: 'h1' });
    expect(m[1]).toMatchObject({ k: 'p', align: 'center' });
    expect(m.filter((b) => b.k === 'li').length).toBe(5);
    expect(m.find((b) => b.k === 'table')).toBeTruthy();
    expect(m.some((b) => b.k === 'pb')).toBe(true);
  });
});
describe('docx', () => {
  it('writes a zip with the main parts', async () => {
    const blob = await modelToDocx(htmlToModel(SAMPLE), undefined, 'T');
    const buf = Buffer.from(await blob.arrayBuffer());
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    writeFileSync('/tmp/meedoc-sample.docx', buf);
  });
});
import { docxToHtml } from '../src/io/docximport';
describe('docx round trip', () => {
  it('keeps text, lists, table, break', async () => {
    const blob = await modelToDocx(htmlToModel(SAMPLE), undefined, 'T');
    const r = await docxToHtml(await blob.arrayBuffer());
    expect(r.html).toContain('<h1>Quarterly report</h1>');
    expect(r.html).toContain('<b>bold</b>');
    expect(r.html).toContain('color: #ff0000');
    expect(r.html).toMatch(/<ul><li>one<\/li>|<ul><li>one/);
    expect(r.html).toContain('<ol>');
    expect(r.html).toContain('<table>');
    expect(r.html).toContain('class="pb"');
    expect(r.html).toContain('href="https://meeket.in"');
    expect(r.page.size).toBe('A4');
  });
});
describe('list markers', () => {
  it('keeps letters, romans and square bullets through docx', async () => {
    const html = '<ol style="list-style-type: upper-roman"><li>One</li></ol><p>x</p><ol style="list-style-type: lower-alpha"><li>Two</li></ol><p>x</p><ul style="list-style-type: square"><li>Three</li></ul>';
    const back = await docxToHtml(await (await modelToDocx(htmlToModel(html), undefined, 'T')).arrayBuffer()); const text = back.html;
    expect(text).toContain('upper-roman'); expect(text).toContain('lower-alpha'); expect(text).toContain('square');
  });
});
import { modelToMd, mdToHtml, modelToRtf, rtfToHtml, csvToHtml, modelToTxt } from '../src/io/text';
describe('text formats', () => {
  it('markdown round trip', () => {
    const md = modelToMd(htmlToModel(SAMPLE));
    expect(md).toContain('# Quarterly report'); expect(md).toContain('**bold**'); expect(md).toContain('| Name | Qty |'); expect(md).toContain('- one');
    const h = mdToHtml(md);
    expect(h).toContain('<h1>Quarterly report</h1>'); expect(h).toContain('<b>bold</b>'); expect(h).toContain('<table>'); expect(h).toContain('<ul>');
  });
  it('rtf round trip', () => {
    const r = modelToRtf(htmlToModel('<p><b>Hi</b> there \u0928\u092e\u0938\u094d\u0924\u0947 <i>x</i></p>'));
    const h = rtfToHtml(r);
    expect(h).toContain('<b>Hi</b>'); expect(h).toContain('\u0928\u092e\u0938\u094d\u0924\u0947'); expect(h).toContain('<i>x</i>');
  });
  it('csv and txt', () => {
    expect(csvToHtml('a,b\n"x,1",2\n')).toContain('x,1');
    expect(modelToTxt(htmlToModel('<h1>A</h1><p>b</p>'))).toBe('A\n\nb\n');
  });
});
import { modelToOdt, odtToHtml } from '../src/io/odf';
describe('odt', () => {
  it('round trips', async () => {
    const blob = await modelToOdt(htmlToModel(SAMPLE), undefined, 'T');
    writeFileSync('/tmp/meedoc-sample.odt', Buffer.from(await blob.arrayBuffer()));
    const r = await odtToHtml(await blob.arrayBuffer());
    expect(r.html).toContain('<h1'); expect(r.html).toContain('Quarterly report'); expect(r.html).toContain('font-weight: bold'); expect(r.html).toContain('<table>'); expect(r.html).toContain('<ul>'); expect(r.html).toContain('<ol>');
  });
});

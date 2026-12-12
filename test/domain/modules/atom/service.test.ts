import { describe, expect, it } from '@jest/globals';

import { AtomService } from '@/domain/modules/atom';

const atom = new AtomService();

describe('AtomService', () => {
  it('escapes markup and drops characters XML cannot carry', () => {
    expect(atom.escapeXml(`<a href="x">'&'</a>\u0001`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;',
    );
  });

  it('writes the feed and its entries, leaving out what an entry lacks', () => {
    const xml = atom.atomXml({
      id: 'urn:f',
      title: 'Saved & kept',
      self: 'https://p/feed.xml',
      site: 'https://p',
      updated: '2026-10-02T00:00:00Z',
      entries: [
        {
          id: 'urn:1',
          title: 'One',
          url: 'https://x/1?a=1&b=2',
          updated: '2026-10-02T00:00:00Z',
          summary: 'Sum',
          source: 'X',
        },
        {
          id: 'urn:2',
          title: 'Two',
          url: 'https://x/2',
          updated: '2026-10-01T00:00:00Z',
        },
      ],
    });
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(xml).toContain('<title>Saved &amp; kept</title>');
    expect(xml).toContain(
      '<link rel="alternate" href="https://x/1?a=1&amp;b=2"/>',
    );
    expect(xml).toContain('<author><name>X</name></author>');
    expect(xml.match(/<entry>/gu)).toHaveLength(2);
    expect(xml.match(/<summary>/gu)).toHaveLength(1);
  });

  it('writes an entry’s text and its categories, escaped', () => {
    const xml = atom.atomXml({
      id: 'urn:f',
      title: 'F',
      self: 'https://p/feed.xml',
      site: 'https://p',
      updated: '2026-10-02T00:00:00Z',
      entries: [
        {
          id: 'urn:1',
          title: 'One',
          url: 'https://x/1',
          updated: '2026-10-02T00:00:00Z',
          content: 'a < b',
          categories: ['c&d'],
        },
      ],
    });
    expect(xml).toContain('<content type="text">a &lt; b</content>');
    expect(xml).toContain('<category term="c&amp;d"/>');
  });

  it('drops exactly the control characters XML 1.0 cannot carry', () => {
    for (let code = 0; code < 0x80; code += 1) {
      const character = String.fromCodePoint(code);
      const forbidden =
        code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d;
      expect(atom.escapeXml(`a${character}b`)).toBe(
        forbidden ? 'ab' : `a${atom.escapeXml(character)}b`,
      );
    }
    expect(atom.escapeXml('a\tb\nc\rd')).toBe('a\tb\nc\rd');
    expect(atom.escapeXml('a\u0000\u000B\u001Fb')).toBe('ab');
  });

  it('quotes each highlight, then the note', () => {
    expect(atom.highlightsText(['a', 'b'], 'n')).toBe('“a”\n\n“b”\n\nn');
  });

  it('leaves out a missing note', () => {
    expect(atom.highlightsText(['a'], null)).toBe('“a”');
  });
});

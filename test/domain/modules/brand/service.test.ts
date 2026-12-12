import { describe, expect, it } from '@jest/globals';

import {
  BrandService,
  CONTACT_EMAIL,
  PRIVACY_LAST_UPDATED,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
  SOURCE_URL,
  TERMS_LAST_UPDATED,
} from '@/domain/modules/brand';

const GIVES_THE_SITE_AN_PATTERN = /^https:\/\/[^/]+$/u;
const SITE_IDENTITY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

describe('site identity', () => {
  it('gives the site an https address with no trailing slash', () => {
    expect(SITE_URL).toMatch(GIVES_THE_SITE_AN_PATTERN);
  });

  it('names the site in its address', () => {
    expect(
      new URL(SITE_URL).hostname.startsWith(`${SITE_NAME.toLowerCase()}.`),
    ).toBe(true);
  });

  it('gives the site a default title and description', () => {
    expect(SITE_TITLE).not.toBe('');
    expect(SITE_DESCRIPTION).not.toBe('');
  });

  it('gives a contact address for data and terms questions', () => {
    expect(CONTACT_EMAIL).toBe('mridang.agarwalla@gmail.com');
  });

  it.each([PRIVACY_LAST_UPDATED, TERMS_LAST_UPDATED])(
    'dates the legal pages as ISO days (%s)',
    (day) => {
      expect(day).toMatch(SITE_IDENTITY_PATTERN);
    },
  );
});

describe('the legal pages’ constants', () => {
  it('points to the source on GitHub', () => {
    expect(SOURCE_URL).toBe('https://github.com/mridang/broadsheet');
  });
});

describe('BrandService', () => {
  const brand = new BrandService();

  it('describes the site, its organisation and its app in one graph', () => {
    const graph = brand.landingJsonLd()['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual([
      'Organization',
      'WebSite',
      'WebApplication',
    ]);
  });

  it('gives every node in the graph an id under the site address', () => {
    for (const node of brand.landingJsonLd()['@graph']) {
      expect(node['@id'].startsWith(`${SITE_URL}/#`)).toBe(true);
    }
  });

  it('escapes a < so the JSON cannot close a script element', () => {
    expect(brand.jsonLdText({ text: '</script>' })).toBe(
      String.raw`{"text":"\u003c/script>"}`,
    );
  });
});

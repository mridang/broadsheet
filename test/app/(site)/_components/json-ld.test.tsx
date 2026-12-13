import { describe, expect, it } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';

import { JsonLd } from '@/app/(site)/_components/json-ld';

describe('JsonLd', () => {
  it('renders the text unchanged inside a ld+json script', () => {
    const text = String.raw`{"name":"A \"quoted\" & <b>","@type":"WebSite"}`;
    expect(renderToStaticMarkup(<JsonLd text={text} />)).toBe(
      `<script type="application/ld+json">${text}</script>`,
    );
  });
});

import { describe, expect, it } from '@jest/globals';

import { MostRead } from '@/app/(site)/_components/most-read';
import { html } from '../../../helpers/render';
import { fixtureArticle } from '../../../domain/fixtures';
import type { ArticleSummary } from '@/domain/modules/articles';

const LISTS_THE_STORIES_WITH_PATTERN = /<a[^>]*href="\/article\/1">Big<\/a>/u;

const article = (id: number, title: string | null): ArticleSummary =>
  fixtureArticle({ id, url: `https://x/${id}`, title });

describe('MostRead', () => {
  it('prints nothing when nobody read anything', () => {
    expect(html(<MostRead stories={[]} />)).toBe('');
  });

  it('lists the stories with how many read each', () => {
    const out = html(
      <MostRead
        stories={[
          { article: article(1, 'Big'), count: 3, position: 0 },
          { article: article(2, null), count: 1, position: 1 },
        ]}
      />,
    );
    expect(out).toMatch(LISTS_THE_STORIES_WITH_PATTERN);
    expect(out).toContain('3 readers');
    expect(out).toContain('https://x/2</a>');
    expect(out).toContain('1 reader<');
  });
});

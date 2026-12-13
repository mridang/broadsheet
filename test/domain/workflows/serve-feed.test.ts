import { beforeEach, describe, expect, it } from '@jest/globals';

import { dataServices } from '@/domain/data';
import { createDatabase } from '@/domain/db/client';
import { AtomService } from '@/domain/modules/atom';
import { sha256Hex } from '@/domain/outbound/tokens';
import { ReadTokenStories } from '@/domain/workflows/read-token-stories';
import { ServeFeed } from '@/domain/workflows/serve-feed';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { FeedTokenInput } from '@/domain/modules/tokens';
import type { Data } from '@/domain/data';
import type { Database } from '@/domain/db/client';
import type { ScrapedItem } from '@/domain/scraping/codec';

let db: Database;
let repo: Data;
let serve: ServeFeed;
const ORIGIN = 'https://paper.test';

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  repo = dataServices(db);
  const atom = new AtomService();
  const stories = new ReadTokenStories(
    repo.tokens,
    repo.filters,
    repo.subscriptions,
    repo.models.feeds,
    repo.models.reading,
    repo.models.outbound,
    atom,
    repo.headings,
  );
  serve = new ServeFeed(repo.tokens, stories, atom);
});

const story = (url: string, title: string, bodyText?: string): ScrapedItem => ({
  ...(bodyText ? { body_text: bodyText } : {}),
  url,
  title,
  source: 'Src',
  favicon: '',
  summary: '',
  image: '',
  published_at: '',
  points: 0,
});

/** A token for person 1 with this scope; the token text. */
async function token(input: FeedTokenInput): Promise<string> {
  await repo.tokens.add(1, await sha256Hex('t'), input);
  return 't';
}

const fetchFeed = async (query: string) =>
  serve.serve(
    new Request(`${ORIGIN}/feed.xml${query}`),
    ORIGIN,
    new Date('2026-10-03T00:00:00Z'),
  );

/** Person 1 follows two feeds, one in a section, with today's stories. */
async function paper(): Promise<{ sectionId: number; articleId: number }> {
  const section = await repo.headings.addSection(1, 'Tech');
  const a = (await repo.models.feeds.addFeed(1, 'https://a.test/f'))!;
  const b = (await repo.models.feeds.addFeed(1, 'https://b.test/f'))!;
  await repo.models.feeds.updateFeed(1, a.id, { section_id: section.id });
  await repo.models.reading.writeEdition(a.source_id, '2026-10-02', [
    story('https://x/a', 'Alpha', 'Alpha body.'),
  ]);
  await repo.models.reading.writeEdition(b.source_id, '2026-10-02', [
    story('https://x/b', 'Beta'),
  ]);
  const [article] = await repo.articles.sourceArticles(
    a.source_id,
    '2026-10-02',
  );
  return { sectionId: section.id, articleId: article!.id };
}

describe('ServeFeed', () => {
  it('serves the saves with one tag as Atom', async () => {
    const { articleId } = await paper();
    await repo.models.reading.saveArticle(1, articleId, ['rust']);
    const res = await fetchFeed(
      `?token=${await token({ scope: 'saves', tag: 'rust' })}`,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe(
      'application/atom+xml; charset=utf-8',
    );
    const xml = await res.text();
    expect(xml).toContain('Saved: rust');
    expect(xml).toContain('<title>Alpha</title>');
  });

  it('serves one section', async () => {
    const { sectionId } = await paper();
    const res = await fetchFeed(
      `?token=${await token({ scope: 'section', section_id: sectionId })}`,
    );
    const xml = await res.text();
    expect(xml).toContain('<title>Alpha</title>');
    expect(xml).not.toContain('<title>Beta</title>');
  });

  it('serves the whole edition', async () => {
    await paper();
    const res = await fetchFeed(`?token=${await token({ scope: 'edition' })}`);
    const xml = await res.text();
    expect(xml).toContain('<title>Alpha</title>');
    expect(xml).toContain('<title>Beta</title>');
    expect(xml).toContain('<updated>2026-10-02T00:00:00Z</updated>');
  });

  it('serves only the saves with highlights, quoting them', async () => {
    const { articleId } = await paper();
    const [beta] = await repo.models.feeds.searchArticles(1, {
      q: 'Beta',
      limit: 1,
    });
    await repo.models.reading.saveArticle(1, articleId, []);
    await repo.models.reading.saveArticle(1, beta!.id, []);
    await repo.models.reading.annotateSave(1, articleId, {
      highlights: ['Alpha body'],
      notes: 'Worth it',
    });
    const res = await fetchFeed(
      `?token=${await token({ scope: 'highlights' })}`,
    );
    const xml = await res.text();
    expect(xml).toContain(': Highlights</title>');
    expect(xml).toContain('<title>Alpha</title>');
    expect(xml).not.toContain('<title>Beta</title>');
    expect(xml).toContain('“Alpha body”\n\nWorth it');
  });

  it('refuses a request without a token in plain text', async () => {
    const res = await fetchFeed('');
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
  });

  it('answers 404 for an unknown token', async () => {
    const res = await fetchFeed('?token=nope');
    expect(res.status).toBe(404);
  });

  it('serves what a saved search finds', async () => {
    await paper();
    const { search } = await repo.filters.addSearch(1, 'alpha', null);
    const res = await fetchFeed(
      `?token=${await token({ scope: 'search', search_id: search.id })}`,
    );
    const xml = await res.text();
    expect(xml).toContain('Search: alpha');
    expect(xml).toContain('<title>Alpha</title>');
    expect(xml).not.toContain('<title>Beta</title>');
  });

  it('answers 404 when the saved search has gone', async () => {
    const { search } = await repo.filters.addSearch(1, 'alpha', null);
    const t = await token({ scope: 'search', search_id: search.id });
    await repo.filters.removeSearch(1, search.id);
    const res = await fetchFeed(`?token=${t}`);
    expect(res.status).toBe(404);
  });

  it('answers 404 when the section has gone', async () => {
    const { sectionId } = await paper();
    const t = await token({ scope: 'section', section_id: sectionId });
    await repo.models.feeds.removeSection(1, sectionId);
    const res = await fetchFeed(`?token=${t}`);
    expect(res.status).toBe(404);
  });

  it('carries each story’s kept text and a saved story’s tags', async () => {
    const { articleId } = await paper();
    await repo.models.reading.saveArticle(1, articleId, ['rust', 'go']);
    const res = await fetchFeed(`?token=${await token({ scope: 'saves' })}`);
    const xml = await res.text();
    expect(xml).toContain('<content type="text">Alpha body.</content>');
    expect(xml).toContain('<category term="rust"/>');
  });

  it('leaves disliked stories out of an unread edition feed', async () => {
    await paper();
    await repo.filters.addClassifier(1, {
      kind: 'title',
      value: 'beta',
      score: -1,
    });
    const res = await fetchFeed(
      `?token=${await token({ scope: 'edition', filter: 'unread' })}`,
    );
    const xml = await res.text();
    expect(xml).toContain('<title>Alpha</title>');
    expect(xml).not.toContain('<title>Beta</title>');
  });

  it('keeps only liked stories in a focus feed, and says so in its title', async () => {
    await paper();
    await repo.filters.addClassifier(1, {
      kind: 'title',
      value: 'beta',
      score: 1,
    });
    const res = await fetchFeed(
      `?token=${await token({ scope: 'edition', filter: 'focus' })}`,
    );
    const xml = await res.text();
    expect(xml).toContain('(focus)');
    expect(xml).toContain('<title>Beta</title>');
    expect(xml).not.toContain('<title>Alpha</title>');
  });

  it('links a saves feed to its page on the site', async () => {
    const res = await fetchFeed(
      `?token=${await token({ scope: 'saves', tag: 'a b' })}`,
    );
    const xml = await res.text();
    expect(xml).toContain(
      '<link rel="alternate" href="https://paper.test/saved?tag=a%20b"/>',
    );
  });
});

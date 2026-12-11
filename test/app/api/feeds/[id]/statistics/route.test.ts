import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';

import { SESSION_COOKIE } from '@/domain/auth/app';
import { dataServices } from '@/domain/services';
import { createDatabase } from '@/domain/db/client';
import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import {
  SESSION_SECRET,
  tokenFor,
} from '../../../../../domain/auth/auth-test-kit';
import type { Data } from '@/domain/services';

const REPORTS_THE_LAST_FETCH_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;

const refreshSource = jest.fn<(...args: unknown[]) => Promise<object>>(
  async () => ({ ok: true, n: 0 }),
);
// eslint-disable-next-line tslop/no-module-mocking -- the route imports the scraper directly, so the test replaces that module; injecting it would change the route's public API
jest.unstable_mockModule('@/domain/scraping/index', () => ({
  refreshSource,
  discoverFeed: async (url: string) => url,
  todayEdition: () => new Date().toISOString().slice(0, 10),
}));

const route = await import('@/app/api/feeds/[id]/statistics/route');

let restore: () => void;
let repo: Data;
/** The Cookie header of the signed-in caller; empty for a signed-out one. */
interface CallerCookie {
  [name: string]: string;
}
let auth: CallerCookie;
const origin = 'https://app.test';

beforeEach(async () => {
  refreshSource.mockClear();
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { SESSION_SECRET });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@b.com', 'g8', 'b@b.com');
  repo = dataServices(createDatabase(made.d1));
  auth = {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: 7 })}`,
  };
});

afterEach(() => restore());

const get = async (id: string, headers: Record<string, string> = auth) =>
  route.GET(new Request(`${origin}/api/feeds/${id}/statistics`, { headers }));

describe('GET /api/feeds/:id/statistics', () => {
  it('reports the last fetch, error, failures and stories per day', async () => {
    const feed = (await repo.models.feeds.addFeed(7, 'https://a.test/f'))!;
    await repo.sources.recordFetch(feed.source_id);
    await repo.sources.recordFetch(feed.source_id, 'timeout');
    const res = await get(String(feed.id));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      last_fetched_at: expect.stringMatching(REPORTS_THE_LAST_FETCH_PATTERN),
      last_error: 'timeout',
      fail_count: 1,
      stories_per_day: [],
    });
  });

  it('omits what is unknown', async () => {
    const feed = (await repo.models.feeds.addFeed(7, 'https://a.test/f'))!;
    const res = await get(String(feed.id));
    expect(await res.json()).toEqual({
      fail_count: 0,
      archive_count: 0,
      subscribers: 1,
      active_subscribers: 1,
      story_count: 0,
      stories_last_month: 0,
      average_stories_per_month: 0,
      stories_per_day: [],
      stories_per_month: [],
      stories_per_weekday: {},
      stories_per_hour: {},
      fetch_history: [],
      classifier_counts: { focus: 0, neutral: 0, hidden: 0 },
    });
  });

  it('counts the unread stories as focus, neutral and hidden', async () => {
    const feed = (await repo.models.feeds.addFeed(7, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(
      feed.source_id,
      '2026-10-02',
      ['Rust wins', 'Go news', 'Cats'].map((title, index) => ({
        url: `https://x/${index}`,
        title,
        source: 'Src',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      })),
    );
    await repo.filters.addClassifier(7, {
      kind: 'title',
      value: 'rust',
      score: 1,
    });
    await repo.filters.addClassifier(7, {
      kind: 'title',
      value: 'cats',
      score: -1,
    });
    const res = await get(String(feed.id));
    expect(await res.json()).toMatchObject({
      classifier_counts: { focus: 1, neutral: 1, hidden: 1 },
    });
  });

  it('answers 404 for another person’s feed, a missing one, or a bad id', async () => {
    const feed = (await repo.models.feeds.addFeed(8, 'https://a.test/f'))!;
    for (const id of [String(feed.id), '999', 'imports', '0']) {
      const res = await get(id);
      expect(res.status).toBe(404);
      expect(res.headers.get('content-type')).toBe('application/problem+json');
    }
  });

  it('answers 401 when nobody is signed in', async () => {
    const res = await get('1', {});
    expect(res.status).toBe(401);
  });
});

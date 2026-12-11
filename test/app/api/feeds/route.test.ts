import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { z } from 'zod';

import { SESSION_COOKIE } from '@/domain/auth/app';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  settleBackground,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { SESSION_SECRET, tokenFor } from '../../../domain/auth/auth-test-kit';
import type { DatabaseSync } from 'node:sqlite';

// Identity is resolved from the signed session cookie on the request; the
// resolver has its own tests (test/domain/api/auth). Here we sign a real
// cookie for the caller so the feed endpoints run as that person.
const refreshSource = jest.fn<(...args: unknown[]) => Promise<object>>(
  async () => ({ ok: true, n: 0 }),
);
/** What feed discovery finds for an address; the address itself by default. */
let discovered: (url: string) => string | undefined = (url) => url;
// eslint-disable-next-line tslop/no-module-mocking -- the route imports the scraper directly, so the test replaces that module; injecting it would change the route's public API
jest.unstable_mockModule('@/domain/scraping/index', () => ({
  refreshSource,
  discoverFeed: async (url: string) => discovered(url),
  todayEdition: () => new Date().toISOString().slice(0, 10),
}));

const { GET, POST } = await import('@/app/api/feeds/route');

let raw: DatabaseSync;
let restore: () => void;
/** The Cookie header the browser sends; empty for a signed-out caller. */
/** The Cookie header of the signed-in caller; empty for a signed-out one. */
interface CallerCookie {
  [name: string]: string;
}
let auth: CallerCookie;

/** A Cookie header carrying a signed session for `uid`. */
async function cookieFor(uid: number): Promise<Record<string, string>> {
  return {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: uid })}`,
  };
}

beforeEach(async () => {
  refreshSource.mockClear();
  discovered = (url) => url;
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, { SESSION_SECRET });
  raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@b.com', 'g8', 'b@b.com');
  auth = await cookieFor(7);
});

afterEach(() => restore());

const URL = 'https://app.test/api/feeds';

/** A POST with the given body text, carrying the current caller's cookie. */
const JSON_HEADERS = {
  'content-type': 'application/json',
} satisfies Record<string, string>;
const post = async (
  body: string,
  headers: Record<string, string> = JSON_HEADERS,
) =>
  POST(
    new Request(URL, {
      method: 'POST',
      headers: { ...auth, ...headers },
      body,
    }),
  );

/** The body of a response, as the fields these tests read. */
const body = async (res: Response) =>
  res.json<{ id: string; errors?: string[] }>();

/** A POST of `{ url }`. */
const follow = async (url: string) => post(JSON.stringify({ url }));

/** The feeds stored for a person. */
const stored = (id: number) =>
  raw.prepare('SELECT * FROM subscriptions WHERE user_id = ?').all(id);

describe('POST /api/feeds', () => {
  it('answers 201 with the new feed and where to find it', async () => {
    const res = await follow('https://a.test/feed.xml');
    expect(res.status).toBe(201);
    const feed = await body(res);
    expect(feed).toMatchObject({ url: 'https://a.test/feed.xml' });
    expect(res.headers.get('location')).toBe(
      `https://app.test/api/feeds/${feed.id}`,
    );
    expect(stored(7)).toHaveLength(1);
  });

  it('fetches the first edition of a new feed in the background', async () => {
    const res = await follow('https://a.test/feed.xml');
    await settleBackground();
    expect(res.status).toBe(201);
    expect(refreshSource).toHaveBeenCalledTimes(1);
  });

  it('answers 200 with the same feed when they already follow it, adding nothing', async () => {
    const first = await body(await follow('https://a.test/feed.xml'));
    refreshSource.mockClear();
    const again = await follow('https://a.test/feed.xml');
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(first);
    expect(again.headers.get('location')).toBe(
      `https://app.test/api/feeds/${first.id}`,
    );
    expect(stored(7)).toHaveLength(1);
    expect(refreshSource).not.toHaveBeenCalled();
  });

  it('follows the feed a page declares instead of the page', async () => {
    discovered = () => 'https://a.test/atom.xml';
    const res = await follow('https://a.test/');
    expect(res.status).toBe(201);
    expect(await body(res)).toMatchObject({ url: 'https://a.test/atom.xml' });
  });

  it('answers 200 with the feed already followed that a page leads to', async () => {
    const first = await body(await follow('https://a.test/atom.xml'));
    discovered = () => 'https://a.test/atom.xml';
    const again = await follow('https://a.test/');
    expect(again.status).toBe(200);
    const feed = await body(again);
    expect(feed.id).toBe(first.id);
  });

  it('answers 400 for a page with no feed to be found, storing nothing', async () => {
    discovered = () => undefined;
    const res = await follow('https://a.test/');
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    const problem = await body(res);
    expect(problem.errors).toEqual(['url: no feed was found at this address.']);
    expect(stored(7)).toHaveLength(0);
  });

  it('lets two people follow the same address', async () => {
    await follow('https://a.test/feed.xml');
    auth = await cookieFor(8);
    const res = await follow('https://a.test/feed.xml');
    expect(res.status).toBe(201);
  });

  it('answers 401 as a problem when nobody is signed in, storing nothing', async () => {
    auth = {};
    const res = await follow('https://a.test/feed.xml');
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    expect(stored(7)).toHaveLength(0);
  });

  it('answers 400 naming the field for an address that is not a feed address', async () => {
    const res = await follow('ftp://a.test/f');
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    const problem = await body(res);
    expect(problem.errors).toEqual(['url: must be an http or https address.']);
  });

  it('answers 400 when the body is not a JSON object', async () => {
    const array = await post('[]');
    expect(array.status).toBe(400);
    const malformed = await post('{nope');
    expect(malformed.status).toBe(400);
  });

  it('answers 415 to a form post, the way the old page sent it', async () => {
    const res = await post('url=https%3A%2F%2Fa.test%2Ff', {
      'content-type': 'application/x-www-form-urlencoded',
    });
    expect(res.status).toBe(415);
    expect(stored(7)).toHaveLength(0);
  });
});

const list = async (query = '', headers: Record<string, string> = {}) =>
  GET(new Request(`${URL}${query}`, { headers: { ...auth, ...headers } }));

describe('GET /api/feeds', () => {
  it('lists the person’s feeds as a JSON page by default', async () => {
    await follow('https://a.test/1');
    await follow('https://a.test/2');
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.headers.get('vary')).toBe('Accept');
    const page = await res.json<{
      self: string;
      items: { url: string }[];
    }>();
    expect(page.items.map((f) => f.url)).toEqual([
      'https://a.test/1',
      'https://a.test/2',
    ]);
  });

  it('pages with a cursor and refuses a bad cursor or limit', async () => {
    await follow('https://a.test/1');
    await follow('https://a.test/2');
    const firstRes = await list('?limit=1');
    const first = await firstRes.json<{
      next: string;
      items: unknown[];
    }>();
    expect(first.items).toHaveLength(1);
    const secondRes = await list(
      `?limit=1&cursor=${new globalThis.URL(first.next).searchParams.get('cursor')}`,
    );
    const second = await secondRes.json<{ items: { url: string }[] }>();
    expect(second.items.map((f) => f.url)).toEqual(['https://a.test/2']);
    const badCursor = await list('?cursor=!!');
    expect(badCursor.status).toBe(400);
    const badLimit = await list('?limit=0');
    expect(badLimit.status).toBe(400);
  });

  it('answers OPML for Accept: text/x-opml, sections as folders', async () => {
    await follow('https://a.test/1');
    const feedId = z.looseObject({ id: z.number() }).parse(stored(7)[0]).id;
    raw
      .prepare(
        "INSERT INTO sections (id, user_id, name) VALUES (1, 7, 'Tech & Co')",
      )
      .run();
    raw
      .prepare('UPDATE subscriptions SET section_id = 1 WHERE id = ?')
      .run(feedId);
    await follow('https://a.test/2');
    const res = await list('', { accept: 'text/x-opml' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/x-opml; charset=utf-8');
    expect(res.headers.get('vary')).toBe('Accept');
    const xml = await res.text();
    expect(xml).toContain(
      '<outline text="Tech &amp; Co" title="Tech &amp; Co">',
    );
    expect(xml).toContain('xmlUrl="https://a.test/2"');
  });

  it('lists a feed filed in two sections under both folders in the OPML', async () => {
    await follow('https://a.test/1');
    const feedId = z.looseObject({ id: z.number() }).parse(stored(7)[0]).id;
    raw
      .prepare(
        "INSERT INTO sections (id, user_id, name) VALUES (1, 7, 'Tech'), (2, 7, 'News')",
      )
      .run();
    raw
      .prepare('UPDATE subscriptions SET section_id = 1 WHERE id = ?')
      .run(feedId);
    raw
      .prepare(
        'INSERT INTO subscription_sections (subscription_id, section_id) VALUES (?, 2)',
      )
      .run(feedId);
    const opml = await list('', { accept: 'text/x-opml' });
    const xml = await opml.text();
    expect(xml.match(/xmlUrl="https:\/\/a\.test\/1"/gu)).toHaveLength(2);
  });

  it('carries each feed’s stored title and website in the OPML', async () => {
    await follow('https://a.test/1');
    raw
      .prepare(
        "UPDATE sources SET title = 'Real & True', site_url = 'https://a.test/' WHERE url = 'https://a.test/1'",
      )
      .run();
    const opml = await list('', { accept: 'text/x-opml' });
    const xml = await opml.text();
    expect(xml).toContain('text="Real &amp; True"');
    expect(xml).toContain('htmlUrl="https://a.test/"');
  });

  it('prefers JSON when the client ranks it first', async () => {
    const res = await list('', { accept: 'application/json, text/x-opml' });
    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it('answers 401 when nobody is signed in', async () => {
    const res = await GET(new Request(URL));
    expect(res.status).toBe(401);
  });
});

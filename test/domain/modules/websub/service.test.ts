import { beforeEach, describe, expect, it } from '@jest/globals';

import { dataServices } from '@/domain/data';
import { createDatabase } from '@/domain/db/client';
import { SourcesRepository, SourcesService } from '@/domain/modules/sources';
import { WebsubService } from '@/domain/modules/websub';
import { LEASE_SECONDS } from '@/domain/modules/websub/model';
import { LEASE_SECONDS as CODEC_LEASE_SECONDS } from '@/domain/scraping/codec';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import type { Database } from '@/domain/db/client';

const LINKS = { hub: 'https://hub.test/', self: 'https://a.test/f' };
const NOW = Date.parse('2026-11-01T00:00:00Z');

let db: Database;
let sourceId: number;
let websub: WebsubService;
let asked: Array<{ url: string; init: RequestInit }>;
let status: number;

const source = async () =>
  (await dataServices(db).sources.sourceById(sourceId))!;

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  sourceId = (await dataServices(db).models.feeds.addFeed(
    1,
    'https://a.test/f',
  ))!.source_id;
  asked = [];
  status = 202;
  websub = new WebsubService(new SourcesService(new SourcesRepository(db)), {
    siteUrl: 'https://broadsheet.test',
    fetcher: async (url, init) => {
      asked.push({ url, init });
      return new Response(null, { status });
    },
  });
});

describe('WebsubService.needsSubscription', () => {
  const subscribed = {
    websub_hub: LINKS.hub,
    websub_topic: LINKS.self,
    websub_expires_at: '2026-11-05 00:00:00',
  };

  it('leaves a feed with no hub alone', () => {
    expect(websub.needsSubscription(subscribed, {}, NOW)).toBe(false);
  });

  it('leaves a verified lease with days to run', () => {
    expect(websub.needsSubscription(subscribed, LINKS, NOW)).toBe(false);
  });

  it.each([
    [
      'never subscribed',
      { websub_hub: null, websub_topic: null, websub_expires_at: null },
    ],
    ['not verified', { ...subscribed, websub_expires_at: null }],
    [
      'nearly expired',
      { ...subscribed, websub_expires_at: '2026-11-01 12:00:00' },
    ],
    ['at another hub', { ...subscribed, websub_hub: 'https://old.test/' }],
  ])('subscribes a source %s', (_, state) => {
    expect(websub.needsSubscription(state, LINKS, NOW)).toBe(true);
  });
});

describe('WebsubService.callbackUrl', () => {
  it('is the webhook of the source, outside /api', () => {
    expect(new URL(websub.callbackUrl(42)).pathname).toBe(
      '/webhooks/sources/42',
    );
  });
});

describe('WebsubService.subscribeToHub', () => {
  it('asks the hub for the topic with the callback and a secret it keeps', async () => {
    expect(await websub.subscribeToHub(sourceId, LINKS)).toBe(true);
    const { url, init } = asked[0]!;
    const body = init.body;
    const form = body instanceof URLSearchParams ? body : new URLSearchParams();
    const stored = await source();
    expect(url).toBe(LINKS.hub);
    expect(Object.fromEntries(form)).toMatchObject({
      'hub.mode': 'subscribe',
      'hub.topic': LINKS.self,
      'hub.callback': websub.callbackUrl(sourceId),
      'hub.secret': stored.websub_secret,
    });
    expect(stored).toMatchObject({
      websub_hub: LINKS.hub,
      websub_topic: LINKS.self,
      websub_expires_at: null,
    });
  });

  it('says when the hub refuses', async () => {
    status = 400;
    expect(await websub.subscribeToHub(sourceId, LINKS)).toBe(false);
  });
});

describe('WebsubService.verifyIntent', () => {
  const ask = async (params: Record<string, string>) =>
    websub.verifyIntent(sourceId, new URLSearchParams(params), NOW);

  beforeEach(async () => {
    await websub.subscribeToHub(sourceId, LINKS);
  });

  it('echoes the challenge of a subscription it asked for and keeps the lease', async () => {
    expect(
      await ask({
        'hub.mode': 'subscribe',
        'hub.topic': LINKS.self,
        'hub.challenge': 'abc',
        'hub.lease_seconds': '3600',
      }),
    ).toBe('abc');
    const current = await source();
    expect(current.websub_expires_at).toBe('2026-11-01 01:00:00');
  });

  it('refuses a subscription to another topic', async () => {
    expect(
      await ask({
        'hub.mode': 'subscribe',
        'hub.topic': 'https://evil.test/',
        'hub.challenge': 'abc',
      }),
    ).toBeUndefined();
  });

  it('refuses to unsubscribe from the topic it follows', async () => {
    expect(
      await ask({
        'hub.mode': 'unsubscribe',
        'hub.topic': LINKS.self,
        'hub.challenge': 'abc',
      }),
    ).toBeUndefined();
  });

  it('confirms unsubscribing from a topic it no longer follows', async () => {
    expect(
      await ask({
        'hub.mode': 'unsubscribe',
        'hub.topic': 'https://old.test/f',
        'hub.challenge': 'abc',
      }),
    ).toBe('abc');
  });

  it('forgets a subscription the hub denies', async () => {
    await ask({ 'hub.mode': 'denied', 'hub.topic': LINKS.self });
    const current = await source();
    expect(current.websub_hub).toBeNull();
  });

  it('refuses a source that does not exist', async () => {
    expect(
      await websub.verifyIntent(
        999,
        new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.challenge': 'x' }),
      ),
    ).toBeUndefined();
  });
});

describe('LEASE_SECONDS', () => {
  it('matches the lease the scraping codec asks of a hub', () => {
    expect(LEASE_SECONDS).toBe(CODEC_LEASE_SECONDS);
  });
});

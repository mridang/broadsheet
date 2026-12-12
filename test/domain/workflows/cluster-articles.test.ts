import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { ArticlesRepository, ArticlesService } from '@/domain/modules/articles';
import { ClusteringService } from '@/domain/modules/clustering';
import { IdentityRepository, IdentityService } from '@/domain/modules/identity';
import {
  EMBEDDING_MODEL,
  EmbeddingsService,
} from '@/domain/modules/embeddings';
import { MIN_TITLE_LENGTH, TitlesService } from '@/domain/modules/titles';
import {
  ClusterArticles,
  FeedsReadModel,
  ReadingReadModel,
} from '@/domain/workflows';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { fixtureAi, fixtureEnv } from '../fixtures';
import type { Database } from '@/domain/db/client';

const QUAKE = 'Earthquake hits city';

/**
 * Bindings that embed by title (the quake to one axis, everything else to
 * another, by the last digit of its title) and keep vectors in a plain map.
 * `embedded` records each text the model was sent, in order.
 */
function bindings(stored = new Map<string, number[]>()) {
  const embedded: string[] = [];
  const env = fixtureEnv({
    AI: fixtureAi(async (model, input) => {
      if (model !== EMBEDDING_MODEL) {
        return {};
      }
      const texts = Array.isArray(input['text'])
        ? input['text'].filter((t): t is string => typeof t === 'string')
        : [];
      embedded.push(...texts);
      return {
        data: texts.map((t) => {
          if (t.startsWith('Earthquake')) {
            return [1, 0, 0];
          }
          return t.endsWith('1') ? [0, 1, 0] : [0, 0, 1];
        }),
      };
    }),
    VECTORIZE: {
      upsert: async (vectors: { id: string; values: number[] }[]) => {
        for (const v of vectors) {
          stored.set(v.id, v.values);
        }
        return { ids: [], count: vectors.length };
      },
      getByIds: async (ids: string[]) =>
        ids.flatMap((id) => {
          const values = stored.get(id);
          return values ? [{ id, values }] : [];
        }),
    },
  });
  return { env, embedded, stored };
}

describe('ClusterArticles', () => {
  let db: Database;
  let identity: IdentityService;
  let feeds: FeedsReadModel;
  let reading: ReadingReadModel;
  let articles: ArticlesService;
  let clusterArticles: ClusterArticles;

  beforeEach(async () => {
    db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    identity = new IdentityService(new IdentityRepository(db));
    feeds = new FeedsReadModel(db);
    reading = new ReadingReadModel(db);
    articles = new ArticlesService(new ArticlesRepository(db));
    clusterArticles = new ClusterArticles(
      new ClusteringService({
        titles: new TitlesService(),
        minTitleLength: MIN_TITLE_LENGTH,
      }),
      new EmbeddingsService(),
      feeds,
      articles,
    );
    const user = await identity.upsertUser({ sub: 'g', email: 'a@b.c' });
    for (const n of [1, 2]) {
      const f = await feeds.addFeed(user.id, `https://s${n}.test/rss`);
      await reading.writeEdition(f!.source_id, '2026-11-01', [
        {
          url: `https://s${n}.test/quake`,
          title: QUAKE,
          source: `S${n}`,
          favicon: '',
          summary: '',
          image: '',
          published_at: '',
          points: 0,
        },
        {
          url: `https://s${n}.test/other${n}`,
          title: `Other ${n}`,
          source: `S${n}`,
          favicon: '',
          summary: '',
          image: '',
          published_at: '',
          points: 0,
        },
      ]);
    }
  });

  it('clusters the same story from two sources and leaves the rest alone', async () => {
    const { env } = bindings();
    expect(await clusterArticles.run('2026-11-01', env)).toEqual({
      articles: 4,
      clusters: 1,
    });
    const editionRows = await feeds.editionArticles('2026-11-01');
    const rows = await articles.articlesByIds(editionRows.map((a) => a.id));
    const quakes = rows.filter((a) => a.title === QUAKE);
    expect(new Set(quakes.map((a) => a.cluster_id)).size).toBe(1);
    expect(quakes[0]?.cluster_id).not.toBeNull();
    expect(rows.filter((a) => a.cluster_id === null)).toHaveLength(2);
  });

  it('embeds only the articles the index does not hold yet', async () => {
    const stored = new Map<string, number[]>();
    await clusterArticles.run('2026-11-01', bindings(stored).env);
    const again = bindings(stored);
    await clusterArticles.run('2026-11-01', again.env);
    expect(again.embedded).toEqual([]);
  });

  it('finds a copy published days before, within the lookback', async () => {
    const feed = await feeds.addFeed(1, 'https://s3.test/rss');
    await reading.writeEdition(feed!.source_id, '2026-11-03', [
      {
        url: 'https://s3.test/quake',
        title: QUAKE,
        source: 'S3',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      },
    ]);
    await clusterArticles.run('2026-11-03', bindings().env);
    const windowRows = await feeds.windowArticles('2026-11-01', '2026-11-03');
    const quakes = windowRows.filter((a) => a.title === QUAKE).map((a) => a.id);
    const rows = await articles.articlesByIds(quakes);
    expect(new Set(rows.map((a) => a.cluster_id)).size).toBe(1);
    expect(rows).toHaveLength(3);
  });

  it('forgets clusters older than the time they are kept', async () => {
    await clusterArticles.run('2026-11-01', bindings().env);
    await clusterArticles.run('2026-11-16', bindings().env);
    const editionRows = await feeds.editionArticles('2026-11-01');
    const rows = await articles.articlesByIds(editionRows.map((a) => a.id));
    expect(rows.every((a) => a.cluster_id === null)).toBe(true);
  });

  it('skips clustering without embedding anything when no index is bound', async () => {
    const embedded: string[] = [];
    const env = fixtureEnv({
      AI: fixtureAi(async (_model, input) => {
        embedded.push(String(input['text']));
        return {};
      }),
    });
    expect(await clusterArticles.run('2026-11-01', env)).toEqual({
      articles: 0,
      clusters: 0,
    });
    expect(embedded).toEqual([]);
  });
});

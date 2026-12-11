/**
 * @packageDocumentation
 *
 * Read model: the reading reads that join the tables of more than one module. Each
 * query is moved unchanged from the old repository, because joining across
 * modules cannot change without a schema change. Listed as an exception in
 * `AGENTS.md`.
 */

import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import {
  articles,
  reads,
  saves,
  shares,
  sources,
  subscriptions,
  users,
  feedNotifications,
} from '@/domain/db/schema';
import {
  byRank,
  decayWeight,
  diversify,
  domainOf,
  LIST_SIZE,
  MAX_READ_SECONDS,
  MIN_FOLLOW_SCORE,
  MIN_PEOPLE,
  MIN_READ_SECONDS,
  rank,
  SMALL_FEED_SLOTS,
  titleKey,
  topicOf,
} from '@/domain/trending';
import {
  PASSAGE_LENGTH,
  anyWordQuery,
  chunks,
  collator,
  ftsMatch,
  ftsQuery,
  phrase,
  savedAnnotation,
  searchTerms,
  storyTime,
  summaryColumns,
  tagsOf,
} from '@/domain/shapes';
import { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type {
  ArchiveStats,
  ArchiveSummary,
  Article,
  ArticleSummary,
  DiscoveredArticle,
  Passage,
  PassageQuery,
  RankedSource,
  ReadScope,
  ReadState,
  SavedStory,
  SavedSummary,
  SourceTrendingQuery,
  TrendingArticle,
  TrendingKind,
  TrendingQuery,
  TrendingSource,
} from '@/domain/shapes';
import type { SQL } from 'drizzle-orm';
import type { Database } from '@/domain/db/client';
import type { FeedActivity, ScrapedItem } from '@/domain/scraping/codec';

/** The reading reads that cross modules. */
export class ReadingReadModel {
  readonly db: Database;
  readonly feeds: FeedsReadModel;

  constructor(db: Database) {
    this.db = db;
    this.feeds = new FeedsReadModel(db);
  }

  /**
   * How busy a source is, for scheduling its next fetch: the distinct stories
   * it published in the last 30 days, how many follow it, and whole months
   * since its newest story.
   */
  async sourceActivity(sourceId: number): Promise<FeedActivity> {
    // Both reads run on idx_articles_source_published (migration 0035), keyed
    // by the same expression: the count reads only the last 30 days of this
    // source's entries, the newest story is the last entry. They read every
    // article of the source (twice over) before. A rolling window cannot be a
    // stored counter, as it changes with time alone.
    const published = sql`julianday(coalesce(nullif(${articles.published_at}, ''), ${articles.fetched_at}))`;
    const [recent] = await this.db
      .select({ n: sql<number>`count(distinct ${articles.url})` })
      .from(articles)
      .where(
        and(
          eq(articles.source_id, sourceId),
          sql`${published} >= julianday('now', '-30 days')`,
        ),
      );
    const [latest] = await this.db
      .select({
        newest: sql<number | null>`${published}`,
        now: sql<number>`julianday('now')`,
      })
      .from(articles)
      .where(eq(articles.source_id, sourceId))
      .orderBy(desc(published))
      .limit(1);
    const [source] = await this.db
      .select({ followers: sources.follower_count })
      .from(sources)
      .where(eq(sources.id, sourceId));
    const notifying = await this.db
      .select({ one: sql`1` })
      .from(feedNotifications)
      .innerJoin(
        subscriptions,
        eq(subscriptions.id, feedNotifications.subscription_id),
      )
      .where(eq(subscriptions.source_id, sourceId))
      .limit(1);
    const days =
      latest?.newest === undefined || latest.newest === null
        ? Infinity
        : latest.now - latest.newest;
    return {
      storiesLastMonth: recent?.n ?? 0,
      subscribers: source?.followers ?? 0,
      notified: notifying.length > 0,
      monthsSinceLastStory: Number.isFinite(days) ? Math.floor(days / 30) : 12,
    };
  }

  /**
   * Write one day's edition for a source: upsert the current items dated to
   * `edition`, then drop that edition's rows the feed no longer lists (stories
   * someone saved or read excepted). A same-day re-run is idempotent and keeps each story's
   * id, so links to it and state about it survive; text a re-run could not
   * fetch again is kept. Past editions are never touched — history is kept
   * indefinitely. With `prune` off (a WebSub push, which may carry only the
   * new stories) nothing already stored is dropped.
   */
  async writeEdition(
    sourceId: number,
    edition: string,
    items: ScrapedItem[],
    prune = true,
  ): Promise<void> {
    // The addresses go in as one JSON parameter: D1 binds at most 100.
    const listed = JSON.stringify(items.map((a) => a.url));
    const guids = JSON.stringify(
      items.flatMap((a) => (a.guid ? [a.guid] : [])),
    );
    const stale = this.db.delete(articles).where(
      and(
        eq(articles.source_id, sourceId),
        eq(articles.edition, edition),
        sql`${articles.url} NOT IN (SELECT value FROM json_each(${listed}))`,
        // A story still listed by its id is renamed below, not dropped.
        sql`ifnull(${articles.guid}, '') NOT IN (SELECT value FROM json_each(${guids}))`,
        // Probed per candidate through idx_saves_article and idx_reads_article;
        // `NOT IN (select ... from reads)` built the list of every read by
        // everyone before it could compare the first row.
        sql`not exists (select 1 from ${saves} where ${saves.article_id} = ${articles.id})`,
        sql`not exists (select 1 from ${reads} where ${reads.article_id} = ${articles.id})`,
      ),
    );
    // One INSERT per row: a single multi-row insert blows past D1's ~100
    // bound-variable limit. db.batch runs them in one transaction.
    const upserts = items.map((a) => {
      const row = {
        title: a.title,
        source: a.source || '',
        image: a.image || '',
        favicon: a.favicon || '',
        summary: a.summary || '',
        published_at: a.published_at || '',
        points: a.points || 0,
        body_text: a.body_text || null,
        comments_url: a.comments_url || null,
        guid: a.guid || null,
        author: a.author || null,
        tags: JSON.stringify(a.tags ?? []),
        fetched_at: sql`(datetime('now'))`,
      };
      return this.db
        .insert(articles)
        .values({ source_id: sourceId, url: a.url, edition, ...row })
        .onConflictDoUpdate({
          target: [articles.source_id, articles.url, articles.edition],
          set: {
            ...row,
            body_text: sql`coalesce(excluded.body_text, ${articles.body_text})`,
            original_summary: sql`coalesce(${articles.original_summary}, case when ${articles.summary} is not excluded.summary then ${articles.summary} end)`,
          },
        });
    });
    // A story the feed still lists by its id under a new address keeps its row.
    // One read of the edition's rows decides which items need the update, so
    // an edition is read once and not once per item (the update has no index
    // on the id to search). A fetch that races this one may see the rows a
    // moment later than this read; the worst case is a rename left for the
    // next fetch.
    const renamed = await this.renamedStories(sourceId, edition, items);
    const renames = renamed.map((a) =>
      this.db
        .update(articles)
        .set({ url: a.url })
        .where(
          and(
            eq(articles.source_id, sourceId),
            eq(articles.edition, edition),
            eq(articles.guid, a.guid!),
            ne(articles.url, a.url),
            // Leave it when the new address already has its own row.
            sql`not exists (select 1 from articles as taken where taken.source_id = ${sourceId} and taken.edition = ${edition} and taken.url = ${a.url})`,
          ),
        ),
    );
    const writes = [...renames, ...upserts];
    const [first, ...rest] = writes;
    if (prune) {
      await this.db.batch([stale, ...writes]);
    } else if (first) {
      await this.db.batch([first, ...rest]);
    } else {
      // Nothing to write: no renames and no new rows.
    }
  }

  /**
   * The listed stories that must be renamed in an edition: those whose id
   * (`guid`) a stored row has under another address that no row has yet. It
   * follows the renames in order, as running them one after another would.
   */
  async renamedStories(
    sourceId: number,
    edition: string,
    items: readonly ScrapedItem[],
  ): Promise<ScrapedItem[]> {
    const listed = items.filter((a) => a.guid);
    if (listed.length === 0) {
      return [];
    }
    const stored = await this.db
      .select({ url: articles.url, guid: articles.guid })
      .from(articles)
      .where(
        and(eq(articles.source_id, sourceId), eq(articles.edition, edition)),
      );
    const initial = {
      addresses: new Set(stored.map((r) => r.url)) as ReadonlySet<string>,
      byGuid: new Map(
        Array.from(
          Map.groupBy(
            stored.filter((r) => r.guid),
            (r) => r.guid!,
          ),
          ([guid, rows]): [string, ReadonlySet<string>] => [
            guid,
            new Set(rows.map((r) => r.url)),
          ],
        ),
      ) as ReadonlyMap<string, ReadonlySet<string>>,
      renamed: [] as ScrapedItem[],
    };
    return listed.reduce((state, a) => {
      const held = state.byGuid.get(a.guid!);
      if (
        !held ||
        state.addresses.has(a.url) ||
        ![...held].some((u) => u !== a.url)
      ) {
        return state;
      }
      return {
        addresses: new Set([
          ...[...state.addresses].filter((u) => !held.has(u) || u === a.url),
          a.url,
        ]),
        byGuid: new Map(state.byGuid).set(a.guid!, new Set([a.url])),
        renamed: [...state.renamed, a],
      };
    }, initial).renamed;
  }

  /** The ids of the sources a person follows, as a subquery. */
  followed(userId: number) {
    return this.db
      .select({ id: subscriptions.source_id })
      .from(subscriptions)
      .where(eq(subscriptions.user_id, userId));
  }

  /**
   * Keep a story with these tags, replacing the tags of an earlier save.
   * Undefined when there is no such article in the person's feeds; `created` says whether it is new.
   */
  async saveArticle(
    userId: number,
    articleId: number,
    tags: readonly string[],
  ): Promise<
    { readonly story: SavedStory; readonly created: boolean } | undefined
  > {
    if (!(await this.feeds.getArticle(userId, articleId))) {
      return undefined;
    }
    const before = await this.getSave(userId, articleId);
    const set = { tags: JSON.stringify(tags) };
    await this.db
      .insert(saves)
      .values({ user_id: userId, article_id: articleId, ...set })
      .onConflictDoUpdate({
        target: [saves.user_id, saves.article_id],
        set,
      });
    const story = await this.getSave(userId, articleId);
    return { story: story!, created: !before };
  }

  /** The person's save of this article, or undefined when they have none. */
  async getSave(
    userId: number,
    articleId: number,
  ): Promise<SavedStory | undefined> {
    const [row] = await this.saved()
      .where(and(eq(saves.user_id, userId), eq(saves.article_id, articleId)))
      .limit(1);
    return row ? this.story(row) : undefined;
  }

  /**
   * The person's saved stories, newest save first, optionally only those with
   * one tag or from one source, and with `q` only those matching it as
   * {@link ftsQuery} does, a `tag:` term matching the person's own tags too.
   */
  async listSaves(
    userId: number,
    tag?: string,
    sourceId?: number,
    q = '',
  ): Promise<SavedStory[]> {
    const terms = searchTerms(q);
    const match = ftsMatch(terms, false);
    const rows = await this.saved()
      .where(
        and(
          eq(saves.user_id, userId),
          tag === undefined
            ? undefined
            : sql`exists (select 1 from json_each(${saves.tags}) where json_each.value = ${tag})`,
          sourceId === undefined ? undefined : eq(articles.source_id, sourceId),
          match
            ? sql`${articles.id} IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ${match})`
            : undefined,
          ...terms.tags.map((t) => {
            const tagMatch = `tags : ${phrase(t)}`;
            return sql`(exists (select 1 from json_each(${saves.tags}) where lower(json_each.value) = lower(${t})) OR ${articles.id} IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ${tagMatch}))`;
          }),
        ),
      )
      .orderBy(desc(saves.created_at), desc(saves.article_id));
    return rows.map((row) => this.story(row));
  }

  /** Saves joined to their articles. */
  saved() {
    return this.db
      .select({
        article: summaryColumns,
        tags: saves.tags,
        saved_at: saves.created_at,
        notes: saves.notes,
        highlights: saves.highlights,
      })
      .from(saves)
      .innerJoin(articles, eq(saves.article_id, articles.id));
  }

  story(row: {
    article: ArticleSummary;
    tags: string;
    saved_at: string | null;
    notes: string | null;
    highlights: string;
  }): SavedStory {
    return {
      article: row.article,
      tags: tagsOf(row.tags),
      saved_at: row.saved_at,
      notes: row.notes,
      highlights: tagsOf(row.highlights),
    };
  }

  /**
   * Set the note and highlights on a story the person saved (undefined keeps
   * what is there, null clears the note). Undefined when it is not saved.
   */
  async annotateSave(
    userId: number,
    articleId: number,
    notes: {
      readonly notes?: string | null;
      readonly highlights?: readonly string[];
    },
  ): Promise<SavedStory | undefined> {
    const set: Partial<typeof saves.$inferInsert> = {
      ...(notes.notes === undefined ? {} : { notes: notes.notes }),
      ...(notes.highlights === undefined
        ? {}
        : { highlights: JSON.stringify(notes.highlights) }),
    };
    if (Object.keys(set).length > 0) {
      await this.db
        .update(saves)
        .set(set)
        .where(and(eq(saves.user_id, userId), eq(saves.article_id, articleId)));
    }
    return this.getSave(userId, articleId);
  }

  /**
   * Note that the person opened a story. Undefined when there is no such
   * article in their feeds, else whether this is the first time.
   */
  async markRead(
    userId: number,
    articleId: number,
  ): Promise<boolean | undefined> {
    if (!(await this.feeds.getArticle(userId, articleId))) {
      return undefined;
    }
    const added = await this.db
      .insert(reads)
      .values({ user_id: userId, article_id: articleId })
      .onConflictDoNothing()
      .returning({ id: reads.article_id });
    return added.length > 0;
  }

  /** The stories the person has opened, by id and by address. */
  async readState(userId: number): Promise<ReadState> {
    const rows = await this.db
      .select({ id: articles.id, url: articles.url })
      .from(reads)
      .innerJoin(articles, eq(reads.article_id, articles.id))
      .where(eq(reads.user_id, userId));
    return {
      ids: new Set(rows.map((r) => r.id)),
      urls: new Set(rows.map((r) => r.url)),
    };
  }

  /**
   * The article's address is none the person has opened, under any source.
   * The addresses they opened are listed once (one pass over their reads),
   * not searched again for every article: a `not exists` that joined reads to
   * articles per article read all of the person's reads for each one.
   */
  notRead(userId: number) {
    return sql`${articles.url} not in (select a.url from reads r join articles a on a.id = r.article_id where r.user_id = ${userId})`;
  }

  /**
   * How many stories of each followed feed the person has not opened, by
   * subscription id, counting each story once however many editions carry it.
   */
  async unreadCounts(userId: number): Promise<Map<number, number>> {
    const rows = await this.db
      .select({
        feed_id: subscriptions.id,
        count: sql<number>`count(distinct ${articles.url})`,
      })
      .from(subscriptions)
      .innerJoin(articles, eq(articles.source_id, subscriptions.source_id))
      .where(and(eq(subscriptions.user_id, userId), this.notRead(userId)))
      .groupBy(subscriptions.id);
    return new Map(rows.map((r) => [r.feed_id, r.count]));
  }

  /**
   * The newest stories of one source the person has not opened, at most
   * `limit`, each address once (the latest copy), for counting them by verdict.
   */
  async unreadSourceArticles(
    userId: number,
    sourceId: number,
    limit = 300,
  ): Promise<Article[]> {
    const rows = await this.db
      .select()
      .from(articles)
      .where(and(eq(articles.source_id, sourceId), this.notRead(userId)))
      .orderBy(desc(articles.id))
      .limit(limit);
    return rows.filter(
      (r, index) => rows.findIndex((other) => other.url === r.url) === index,
    );
  }

  /** How much of the person's archive there is, overall and per feed. */
  async archiveStats(userId: number): Promise<ArchiveStats> {
    // One pass over the index entries (source, edition) serves the counts per
    // feed and the totals; they were two passes over the same entries.
    const [feeds, days, [saved], [read]] = await Promise.all([
      this.feeds.listFeeds(userId),
      this.db
        .select({
          source_id: articles.source_id,
          edition: articles.edition,
          count: sql<number>`count(*)`,
        })
        .from(articles)
        .where(inArray(articles.source_id, this.followed(userId)))
        .groupBy(articles.source_id, articles.edition),
      this.db
        .select({ count: sql<number>`count(*)` })
        .from(saves)
        .where(eq(saves.user_id, userId)),
      this.db
        .select({ count: sql<number>`count(*)` })
        .from(reads)
        .where(eq(reads.user_id, userId)),
    ]);
    const counts = new Map(
      Array.from(
        Map.groupBy(days, (day) => day.source_id),
        ([sourceId, group]): [number, number] => [
          sourceId,
          group.reduce((n, day) => n + day.count, 0),
        ],
      ),
    );
    const editionNames = new Set(
      days.flatMap((day) => (day.edition === null ? [] : [day.edition])),
    );
    const total = days.reduce((n, day) => n + day.count, 0);
    const ordered = [...editionNames].toSorted((a, b) =>
      collator.compare(a, b),
    );
    return {
      articles: total,
      editions: editionNames.size,
      oldest_edition: ordered[0] ?? null,
      newest_edition: ordered.at(-1) ?? null,
      saved: saved?.count ?? 0,
      read: read?.count ?? 0,
      feeds: feeds
        .map((f) => ({
          feed_id: f.id,
          title: f.title ?? f.url,
          articles: counts.get(f.source_id) ?? 0,
        }))
        .toSorted((a, b) => b.articles - a.articles || a.feed_id - b.feed_id),
    };
  }

  /**
   * A trending list of the articles from sources the person follows, as
   * NewsBlur serves its well read, long, good and most-saved lists: each
   * story is scored by `order` from the reads and saves since `since`, a
   * story counts only once {@link MIN_PEOPLE} people are behind it, the
   * ranked list is spread out by feed, site, publisher and topic, and it is
   * served from the top (or the end with `sort=oldest`). Only counts leave
   * here, never who. Returns the page after `after`, and one more when
   * another page follows.
   */
  async trendingArticles(
    userId: number,
    { order, since, after, unread, sort, limit }: TrendingQuery,
  ): Promise<TrendingArticle[]> {
    const text = sql`trim(coalesce(${articles.body_text}, ''))`;
    const words = sql<number>`(case when ${text} = '' then 0 else length(${text}) - length(replace(${text}, ' ', '')) + 1 end)`;
    const savers = sql<number>`(select count(*) from ${saves} where ${saves.article_id} = ${articles.id} and ${saves.created_at} >= ${since})`;
    // The source's own counter: a count of its subscriptions per article read
    // every follower once for each story.
    const followers = sql<number>`${sources.follower_count}`;
    const acts = order === 'saves' ? saves : reads;
    const rows = await this.db
      .select({
        article: summaryColumns,
        words,
        savers,
        followers,
        seconds:
          order === 'saves'
            ? sql<string>`''`
            : sql<string>`group_concat(${reads.seconds})`,
        site: sources.site_url,
        feed: sources.url,
        publisher: sources.title,
      })
      .from(acts)
      .innerJoin(articles, eq(acts.article_id, articles.id))
      .innerJoin(sources, eq(sources.id, articles.source_id))
      .where(
        and(
          sql`${acts.created_at} >= ${since}`,
          inArray(articles.source_id, this.followed(userId)),
          unread
            ? sql`not exists (select 1 from ${reads} as mine where mine.user_id = ${userId} and mine.article_id = ${articles.id})`
            : undefined,
        ),
      )
      .groupBy(articles.id);
    const byId = new Map(rows.map((r) => [r.article.id, r]));
    const ranked = rows
      .flatMap((r) => {
        const seconds = r.seconds ? r.seconds.split(',').map(Number) : [];
        const scored = rank(order, {
          id: r.article.id,
          seconds,
          savers: r.savers,
          words: r.words,
        });
        return scored ? [scored] : [];
      })
      .toSorted(byRank)
      .slice(0, LIST_SIZE[order]);
    const candidates = ranked.map((scored) => {
      const r = byId.get(scored.id)!;
      return {
        ...scored,
        source: r.article.source_id,
        domain: domainOf(r.site || r.feed),
        publisher: titleKey(r.publisher ?? ''),
        topic: topicOf(r.article.title ?? ''),
        cluster: r.article.cluster_id,
        title: titleKey(r.article.title ?? ''),
        followers: r.followers,
      };
    });
    const diversified = diversify(
      candidates,
      order === 'good_reads' ? SMALL_FEED_SLOTS : 0,
    );
    const served = sort === 'oldest' ? diversified.toReversed() : diversified;
    const found = after ? served.findIndex((c) => c.id === after.id) : -1;
    const resume = found === -1 ? after?.position : found;
    const start = resume === undefined ? 0 : resume + 1;
    return served.slice(start, start + limit + 1).map((c, index) => ({
      article: byId.get(c.id)!.article,
      count: c.count,
      position: start + index,
    }));
  }

  /**
   * The sources most read (or most newly followed) since `since`, across
   * everyone, most first, as NewsBlur's trending feeds. Reads rank by
   * distinct readers or seconds spent; follows by new followers, each counted
   * less the older it is, needing a weighted {@link MIN_FOLLOW_SCORE}. It
   * reaches past what the caller follows, so only sources at least
   * {@link MIN_PEOPLE} people follow and rank by show (a feed address one
   * person uses may be private to them), stale sources stay out, and only
   * counts leave here. Asks for one more than `limit`.
   */
  async trendingSources({
    order,
    since,
    freshSince,
    days,
    now,
    after,
    limit,
  }: SourceTrendingQuery): Promise<TrendingSource[]> {
    const followers = sql<number>`${sources.follower_count}`;
    const fresh = sql`exists (select 1 from ${articles} where ${articles.source_id} = ${sources.id} and ${articles.edition} >= ${freshSince})`;
    const details = {
      id: sources.id,
      url: sources.url,
      title: sources.title,
      site_url: sources.site_url,
      followers,
    };
    const followRows =
      order === 'follows'
        ? await this.db
            .select({ ...details, at: subscriptions.created_at })
            .from(subscriptions)
            .innerJoin(sources, eq(sources.id, subscriptions.source_id))
            .where(and(sql`${subscriptions.created_at} >= ${since}`, fresh))
        : [];
    const nowMs = Date.parse(`${now.replace(' ', 'T')}Z`);
    const followScored = [...Map.groupBy(followRows, (row) => row.id)].flatMap(
      ([, group]) => {
        const first = group[0]!;
        const count =
          Math.round(
            group.reduce(
              (sum, row) =>
                sum +
                decayWeight(
                  days,
                  Math.max(
                    0,
                    Math.floor(
                      (nowMs -
                        Date.parse(`${(row.at ?? now).replace(' ', 'T')}Z`)) /
                        86_400_000,
                    ),
                  ),
                ),
              0,
            ) * 100,
          ) / 100;
        return count >= MIN_FOLLOW_SCORE
          ? [
              {
                source: {
                  id: first.id,
                  url: first.url,
                  title: first.title,
                  site_url: first.site_url,
                  followers: first.followers,
                },
                count,
              },
            ]
          : [];
      },
    );
    const timed = sql`${reads.seconds} >= ${MIN_READ_SECONDS}`;
    const readRows =
      order === 'follows'
        ? []
        : await this.db
            .select({
              ...details,
              people:
                order === 'read_time'
                  ? sql<number>`count(distinct case when ${timed} then ${reads.user_id} end)`
                  : sql<number>`count(distinct ${reads.user_id})`,
              score:
                order === 'read_time'
                  ? sql<number>`sum(case when ${timed} then min(${reads.seconds}, ${MAX_READ_SECONDS}) else 0 end)`
                  : sql<number>`count(distinct ${reads.user_id})`,
            })
            .from(reads)
            .innerJoin(articles, eq(articles.id, reads.article_id))
            .innerJoin(sources, eq(sources.id, articles.source_id))
            .where(and(sql`${reads.created_at} >= ${since}`, fresh))
            .groupBy(sources.id);
    const readScored = readRows.flatMap(({ people, score, ...source }) =>
      people >= MIN_PEOPLE ? [{ source, count: score }] : [],
    );
    const scored: { source: Omit<TrendingSource, 'count'>; count: number }[] = [
      ...followScored,
      ...readScored,
    ];
    return scored
      .filter(({ source }) => source.followers >= MIN_PEOPLE)
      .filter(
        ({ source, count }) =>
          !after ||
          count < after.count ||
          (count === after.count && source.id < after.id),
      )
      .toSorted((a, b) => b.count - a.count || b.source.id - a.source.id)
      .slice(0, limit + 1)
      .map(({ source, count }) => ({
        ...source,
        followers: source.followers,
        count,
      }));
  }

  /** The sources of the stories a person has read. */
  async readSourceIds(userId: number): Promise<Set<number>> {
    const rows = await this.db
      .selectDistinct({ id: articles.source_id })
      .from(reads)
      .innerJoin(articles, eq(reads.article_id, articles.id))
      .where(eq(reads.user_id, userId));
    return new Set(rows.map((r) => r.id));
  }

  /**
   * The articles the most people read (saved, or shared) since `since`, across
   * everyone, most first, at most `limit`, with how many did. Only counts
   * leave the database, never who.
   */
  async popularArticles(
    order: 'reads' | 'saves' | 'shares',
    since: string,
    limit: number,
  ): Promise<{ readonly article: Article; readonly count: number }[]> {
    const acts = { reads, saves, shares }[order];
    const count = sql<number>`count(*)`;
    const rows = await this.db
      .select({ article: getTableColumns(articles), count })
      .from(acts)
      .innerJoin(articles, eq(acts.article_id, articles.id))
      .where(sql`${acts.created_at} >= ${since}`)
      .groupBy(articles.id)
      .orderBy(desc(count), desc(articles.id))
      .limit(limit);
    return rows.map((r) => ({ article: r.article, count: r.count }));
  }

  /** Articles the person follows, saved or read: what the assistant may draw on. */
  reachable(userId: number) {
    const mine = (table: typeof saves | typeof reads) =>
      this.db
        .select({ id: table.article_id })
        .from(table)
        .where(eq(table.user_id, userId));
    return or(
      inArray(articles.source_id, this.followed(userId)),
      inArray(articles.id, mine(saves)),
      inArray(articles.id, mine(reads)),
    );
  }

  /** The columns of a {@link Passage}. */
  passageColumns() {
    return {
      id: articles.id,
      title: articles.title,
      source: articles.source,
      summary: articles.summary,
      text: sql<string>`substr(coalesce(${articles.body_text}, ''), 1, ${PASSAGE_LENGTH})`,
      date: sql<
        string | null
      >`substr(coalesce(nullif(${articles.published_at}, ''), ${articles.edition}), 1, 10)`,
    };
  }

  /** The day an article counts as, for date ranges. */
  day() {
    return sql`substr(coalesce(nullif(${articles.published_at}, ''), ${articles.edition}), 1, 10)`;
  }

  /**
   * The articles a person may ask the assistant about (from sources they
   * follow, or ones they saved or read) that hold any word of `question`,
   * best match first, as passages, narrowed by `query`.
   */
  async retrievePassages(
    userId: number,
    question: string,
    { since, until, source, limit = 6 }: PassageQuery = {},
  ): Promise<Passage[]> {
    const match = anyWordQuery(question);
    if (!match) {
      return [];
    }
    const sourcePattern = `%${source}%`;
    return this.db
      .select(this.passageColumns())
      .from(articles)
      .innerJoin(sql`articles_fts f`, sql`f.rowid = ${articles.id}`)
      .where(
        and(
          sql`articles_fts MATCH ${match}`,
          this.reachable(userId),
          since ? sql`${this.day()} >= ${since}` : undefined,
          until ? sql`${this.day()} <= ${until}` : undefined,
          source
            ? sql`(${articles.source} LIKE ${sourcePattern} OR ${articles.url} LIKE ${sourcePattern})`
            : undefined,
        ),
      )
      .orderBy(sql`f.rank`, desc(articles.id))
      .limit(limit);
  }

  /** The person's saved stories, newest save first, with `tag` and holding any word of `query`. */
  async savedPassages(
    userId: number,
    {
      query = '',
      tag,
      limit = 10,
    }: { query?: string; tag?: string; limit?: number },
  ): Promise<Passage[]> {
    const match = anyWordQuery(query);
    return this.db
      .select({
        ...this.passageColumns(),
        notes: saves.notes,
        highlights: saves.highlights,
      })
      .from(saves)
      .innerJoin(articles, eq(saves.article_id, articles.id))
      .where(
        and(
          eq(saves.user_id, userId),
          tag === undefined
            ? undefined
            : sql`exists (select 1 from json_each(${saves.tags}) where json_each.value = ${tag})`,
          match
            ? sql`${articles.id} IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ${match})`
            : undefined,
        ),
      )
      .orderBy(desc(saves.created_at), desc(saves.article_id))
      .limit(limit)
      .then((rows) =>
        rows.map(({ notes, highlights, ...p }) => ({
          ...p,
          ...savedAnnotation(notes, highlights),
        })),
      );
  }

  /**
   * Stories people shared (shares are public), newest first, holding any word
   * of `query` when given, each annotated with who shared it and their comment.
   */
  async sharedPassages({
    query = '',
    limit = 10,
  }: {
    query?: string;
    limit?: number;
  }): Promise<Passage[]> {
    const match = anyWordQuery(query);
    const rows = await this.db
      .select({
        ...this.passageColumns(),
        sharer: users.name,
        comments: shares.comments,
      })
      .from(shares)
      .innerJoin(articles, eq(shares.article_id, articles.id))
      .innerJoin(users, eq(users.id, shares.user_id))
      .where(
        match
          ? sql`${articles.id} IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ${match})`
          : undefined,
      )
      .orderBy(desc(shares.created_at), desc(shares.id))
      .limit(limit);
    return rows.map(({ sharer, comments, ...p }) => {
      const note = comments ? `: ${comments}` : '';
      return {
        ...p,
        annotation: `Shared by ${sharer || 'a reader'}${note}`,
      };
    });
  }

  /** The stories the person opened in the last `days` days, newest first. */
  async recentReadPassages(
    userId: number,
    days: number,
    limit = 10,
  ): Promise<Passage[]> {
    const span = `-${days} days`;
    return this.db
      .select(this.passageColumns())
      .from(reads)
      .innerJoin(articles, eq(reads.article_id, articles.id))
      .where(
        and(
          eq(reads.user_id, userId),
          sql`${reads.created_at} >= datetime('now', ${span})`,
        ),
      )
      .orderBy(desc(reads.created_at), desc(reads.article_id))
      .limit(limit);
  }

  /** One article with its text, if the person follows its source, saved or read it. */
  async reachableArticle(
    userId: number,
    id: number,
  ): Promise<Article | undefined> {
    const [row] = await this.db
      .select()
      .from(articles)
      .where(and(eq(articles.id, id), this.reachable(userId)))
      .limit(1);
    return row;
  }

  /** The person's saves at a glance: how many, their tags, sources and newest saves. */
  async savedSummary(userId: number): Promise<SavedSummary> {
    const count = sql<number>`count(*)`;
    const [total] = await this.db
      .select({ n: count })
      .from(saves)
      .where(eq(saves.user_id, userId));
    const sourcesSaved = await this.db
      .select({ source: articles.source, count })
      .from(saves)
      .innerJoin(articles, eq(saves.article_id, articles.id))
      .where(
        and(
          eq(saves.user_id, userId),
          sql`coalesce(${articles.source}, '') <> ''`,
        ),
      )
      .groupBy(articles.source)
      .orderBy(desc(count), asc(articles.source))
      .limit(5);
    const recent = await this.db
      .select({ id: articles.id, title: articles.title })
      .from(saves)
      .innerJoin(articles, eq(saves.article_id, articles.id))
      .where(eq(saves.user_id, userId))
      .orderBy(desc(saves.created_at), desc(saves.article_id))
      .limit(5);
    const archive = await this.archiveSummary(userId);
    return {
      saves: total?.n ?? 0,
      tags: archive.tags,
      top_sources: sourcesSaved.map((r) => ({
        source: r.source ?? '',
        count: r.count,
      })),
      recent,
    };
  }

  /** Counts of what the person's archive holds, with their busiest sources and tags. */
  async archiveSummary(userId: number): Promise<ArchiveSummary> {
    const count = sql<number>`count(*)`;
    const [followed] = await this.db
      .select({ n: count })
      .from(subscriptions)
      .where(eq(subscriptions.user_id, userId));
    const [stories] = await this.db
      .select({ n: count })
      .from(articles)
      .where(inArray(articles.source_id, this.followed(userId)));
    const [saved] = await this.db
      .select({ n: count })
      .from(saves)
      .where(eq(saves.user_id, userId));
    const [read] = await this.db
      .select({ n: count })
      .from(reads)
      .where(eq(reads.user_id, userId));
    const top = await this.db
      .select({ source: articles.source, count })
      .from(reads)
      .innerJoin(articles, eq(reads.article_id, articles.id))
      .where(
        and(
          eq(reads.user_id, userId),
          sql`coalesce(${articles.source}, '') <> ''`,
        ),
      )
      .groupBy(articles.source)
      .orderBy(desc(count), asc(articles.source))
      .limit(5);
    const tags = await this.db
      .select({ tag: sql<string>`json_each.value`, count })
      .from(saves)
      .innerJoin(sql`json_each(${saves.tags})`, sql`1 = 1`)
      .where(eq(saves.user_id, userId))
      .groupBy(sql`json_each.value`)
      .orderBy(desc(count), asc(sql`json_each.value`))
      .limit(10);
    return {
      sources: followed?.n ?? 0,
      articles: stories?.n ?? 0,
      saves: saved?.n ?? 0,
      reads: read?.n ?? 0,
      top_sources: top.map((r) => ({
        source: r.source ?? '',
        count: r.count,
      })),
      tags: tags.map((r) => ({ tag: r.tag, count: r.count })),
    };
  }

  /**
   * NewsBlur's discover: stories from any source that share words with the title of the article
   * `articleId` (one the person can reach), best match first, leaving out the
   * article itself and other copies of its address. Undefined when the person
   * cannot reach it.
   */
  async discoverArticles(
    userId: number,
    articleId: number,
    limit = 5,
  ): Promise<DiscoveredArticle[] | undefined> {
    const article = await this.reachableArticle(userId, articleId);
    if (!article) {
      return undefined;
    }
    const match = anyWordQuery(article.title ?? '');
    if (!match) {
      return [];
    }
    const followedRows = await this.followed(userId);
    const followed = new Set(followedRows.map((r) => r.id));
    const rows = await this.db
      .select({ article: summaryColumns, source_url: sources.url })
      .from(articles)
      .innerJoin(sources, eq(sources.id, articles.source_id))
      .innerJoin(sql`articles_fts f`, sql`f.rowid = ${articles.id}`)
      .where(
        and(sql`articles_fts MATCH ${match}`, ne(articles.url, article.url)),
      )
      .orderBy(sql`f.rank`, desc(articles.id))
      .limit(limit * 3);
    return rows
      .filter(
        (r, index) =>
          rows.findIndex((other) => other.article.url === r.article.url) ===
          index,
      )
      .slice(0, limit)
      .map((r) => ({ ...r, followed: followed.has(r.article.source_id) }));
  }

  /**
   * How many of the person's saves came from each source. A story whose
   * source they no longer follow is counted under it all the same.
   */
  async savedSourceCounts(
    userId: number,
  ): Promise<{ readonly source_id: number; readonly count: number }[]> {
    return this.db
      .select({ source_id: articles.source_id, count: sql<number>`count(*)` })
      .from(saves)
      .innerJoin(articles, eq(saves.article_id, articles.id))
      .where(eq(saves.user_id, userId))
      .groupBy(articles.source_id)
      .orderBy(asc(articles.source_id));
  }

  /**
   * Mark the person's unread stories read, as NewsBlur's mark-all, mark-feed
   * and mark-stories read: all of their feeds or only some sources, only some
   * stories, one edition, and only those published before or after a time.
   * The ids now read: those it marked, and any of the named `articleIds`
   * that were read already (ids not in the person's feeds are left out).
   */
  async markAllRead(userId: number, scope: ReadScope = {}): Promise<number[]> {
    const rows = await this.db
      .select({
        id: articles.id,
        published_at: articles.published_at,
        fetched_at: articles.fetched_at,
        read: sql<number>`exists (select 1 from ${reads} where ${reads.user_id} = ${userId} and ${reads.article_id} = ${articles.id})`,
      })
      .from(articles)
      .where(
        and(
          inArray(articles.source_id, this.followed(userId)),
          scope.sourceIds === undefined
            ? undefined
            : inArray(articles.source_id, [...scope.sourceIds]),
          scope.articleIds === undefined
            ? undefined
            : inArray(articles.id, [...scope.articleIds]),
          scope.edition === undefined
            ? undefined
            : eq(articles.edition, scope.edition),
        ),
      )
      .orderBy(asc(articles.id));
    const inScope = rows.filter((a) => {
      if (!scope.before && !scope.after) {
        return true;
      }
      const at = storyTime(a);
      if (Number.isNaN(at)) {
        return false;
      }
      return (
        (!scope.before || at < scope.before.getTime()) &&
        (!scope.after || at > scope.after.getTime())
      );
    });
    const unread = inScope.filter((a) => !a.read);
    // Thirty rows per INSERT keeps under D1's limit on bound variables.
    const inserts = chunks(unread, 30).map((part) =>
      this.db
        .insert(reads)
        .values(part.map((a) => ({ user_id: userId, article_id: a.id })))
        .onConflictDoNothing(),
    );
    const [first, ...rest] = inserts;
    if (first) {
      await this.db.batch([first, ...rest]);
    }
    return (scope.articleIds ? inScope : unread).map((a) => a.id);
  }

  /**
   * Sources ranked one way, with whether `userId` follows each. Only sources
   * somebody follows rank; their followers are the source's own counter, so
   * the most followed come straight off `idx_sources_followers` (a `score`
   * of null ranks by followers alone). `join` adds a
   * subquery of per-source figures a score needs, computed over the window
   * and not once per source.
   */
  async ranked(
    userId: number,
    score: ReturnType<typeof sql<number>> | null,
    where: ReturnType<typeof and>,
    limit: number,
    join?: { readonly table: SQL; readonly on: SQL },
  ): Promise<RankedSource[]> {
    const followedRows = await this.followed(userId);
    const followed = new Set(followedRows.map((r) => r.id));
    const base = this.db
      .select({
        id: sources.id,
        url: sources.url,
        title: sources.title,
        followers: sources.follower_count,
      })
      .from(sources);
    const rows = await (join ? base.innerJoin(join.table, join.on) : base)
      .where(and(gt(sources.follower_count, 0), where))
      .orderBy(
        ...(score ? [desc(score)] : []),
        desc(sources.follower_count),
        asc(sources.id),
      )
      .limit(limit);
    return rows.map((r) => ({
      ...r,
      followers: r.followers,
      followed: followed.has(r.id),
    }));
  }

  /**
   * Trending sites over the last `days` days, after NewsBlur's discover lists:
   * `popular` has the most followers; `rising` gained the most followers for
   * its size; `hidden` gems are small (at most 50 followers) but most read and
   * saved per follower; `new` arrivals were first followed in the window.
   * The window's follows, reads and saves are found by their time (indexes
   * idx_subscriptions_created, idx_reads_created, idx_saves_created) and
   * grouped by source once, instead of counting each source's own rows.
   */
  async trendingSites(
    userId: number,
    kind: TrendingKind,
    days: number,
    limit: number,
  ): Promise<RankedSource[]> {
    const span = `-${days} days`;
    const since = sql`datetime('now', ${span})`;
    const followers = sql<number>`${sources.follower_count}`;
    switch (kind) {
      case 'popular': {
        return this.ranked(userId, null, and(), limit);
      }
      case 'rising': {
        // `group by +source_id` keeps the planner on the time index: grouped
        // by the bare column it scanned idx_subscriptions_source to avoid a sort.
        return this.ranked(
          userId,
          sql<number>`recent.n * 1.0 / ${followers}`,
          and(),
          limit,
          {
            table: sql`(select source_id, count(*) as n from ${subscriptions} where created_at >= ${since} group by +source_id) as recent`,
            on: sql`recent.source_id = ${sources.id}`,
          },
        );
      }
      case 'hidden': {
        return this.ranked(
          userId,
          sql<number>`engaged.n * 1.0 / ${followers}`,
          and(sql`${followers} <= 50`),
          limit,
          {
            table: sql`
              (select source_id, sum(n) as n from (
                            select a.source_id as source_id, count(*) as n from ${reads} r join ${articles} a on a.id = r.article_id
                              where r.created_at >= ${since} group by a.source_id
                            union all
                            select a.source_id as source_id, count(*) as n from ${saves} v join ${articles} a on a.id = v.article_id
                              where v.created_at >= ${since} group by a.source_id
                          ) group by source_id) as engaged
            `,
            on: sql`engaged.source_id = ${sources.id}`,
          },
        );
      }
      default: {
        return this.ranked(
          userId,
          null,
          and(
            sql`${sources.id} in (select source_id from ${subscriptions} where created_at >= ${since})`,
            sql`not exists (select 1 from ${subscriptions} s3 where s3.source_id = ${sources.id} and s3.created_at < ${since})`,
          ),
          limit,
        );
      }
    }
  }
}

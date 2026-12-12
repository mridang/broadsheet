/**
 * @packageDocumentation
 *
 * Read model: the feeds reads that join the tables of more than one module. Each
 * query is moved unchanged from the old repository, because joining across
 * modules cannot change without a schema change. Listed as an exception in
 * `AGENTS.md`.
 */

import {
  and,
  asc,
  desc,
  eq,
  exists,
  getTableColumns,
  gt,
  gte,
  inArray,
  lte,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import {
  articles,
  promptScores,
  fetchHistory,
  sections,
  sources,
  subscriptionSections,
  subscriptions,
} from '@/domain/db/schema';

import { notMuted } from '@/domain/shared/muted';

import { DUE_SLACK_MS, FETCH_HISTORY_LIMIT } from '@/domain/modules/sources';
import {
  IN_CHUNK,
  SEARCH_SOURCES_PATTERN,
  summaryColumns,
  ArticleChunks,
  ArticleSearch,
} from '@/domain/modules/articles';
import { ArchiveSearch } from '@/domain/modules/archive';
import { FeedFiling, SectionTree } from '@/domain/modules/subscriptions';
import { EditionsRepository } from '@/domain/modules/editions/repository';
import { FiltersRepository } from '@/domain/modules/filters/repository';
import { SubscriptionsRepository } from '@/domain/modules/subscriptions/repository';
import type {
  Article,
  ArticleQuery,
  ArticleSummary,
} from '@/domain/modules/articles';
import type { Classifier } from '@/domain/modules/filters';
import type { Clusterable } from '@/domain/modules/clustering';
import type { DueSource, Source } from '@/domain/modules/sources';
import type {
  Feed,
  FeedChanges,
  FeedStatistics,
} from '@/domain/modules/subscriptions';
import type { RankedSource } from '@/domain/modules/trending';
import type {
  SimilarSource,
  SourceSuggestion,
} from '@/domain/modules/discover';
import type { SQL } from 'drizzle-orm';
import type { Database } from '@/domain/db/client';

const articleChunks = new ArticleChunks();
const articleSearch = new ArticleSearch();
const archiveSearch = new ArchiveSearch();
const feedFiling = new FeedFiling();
const sectionTree = new SectionTree();

/** The feeds reads that cross modules. */
export class FeedsReadModel {
  readonly db: Database;
  readonly editions: EditionsRepository;
  readonly filters: FiltersRepository;
  readonly subscriptions: SubscriptionsRepository;

  constructor(db: Database) {
    this.db = db;
    this.editions = new EditionsRepository(db);
    this.filters = new FiltersRepository(db);
    this.subscriptions = new SubscriptionsRepository(db);
  }

  /** The columns that make a {@link Feed}, over subscriptions joined to sources. */
  feeds() {
    return this.db
      .select({
        id: subscriptions.id,
        user_id: subscriptions.user_id,
        source_id: subscriptions.source_id,
        section_id: subscriptions.section_id,
        url: sources.url,
        title: sql<
          string | null
        >`coalesce(${subscriptions.title_override}, ${sources.title})`,
        muted:
          sql<boolean>`(${subscriptions.muted} != 0 and (${subscriptions.muted_until} is null or ${subscriptions.muted_until} > datetime('now')))`.mapWith(
            Boolean,
          ),
        muted_until: subscriptions.muted_until,
        position: subscriptions.position,
        extra_sections: sql<
          string | null
        >`(select group_concat(${subscriptionSections.section_id}) from ${subscriptionSections} where ${subscriptionSections.subscription_id} = ${subscriptions.id})`,
        custom_icon: subscriptions.custom_icon,
        auto_mark_read_days: subscriptions.auto_mark_read_days,
        created_at: subscriptions.created_at,
        icon: sources.icon,
        format: sources.format,
        site_url: sources.site_url,
        description: sources.description,
        language: sources.language,
        feed_updated_at: sources.feed_updated_at,
        update_minutes: sources.update_minutes,
        last_fetched_at: sources.last_fetched_at,
        header: sources.header,
      })
      .from(subscriptions)
      .innerJoin(sources, eq(subscriptions.source_id, sources.id));
  }

  async listFeeds(userId: number): Promise<Feed[]> {
    const rows = await this.feeds()
      .where(eq(subscriptions.user_id, userId))
      .orderBy(
        asc(subscriptions.position),
        asc(subscriptions.created_at),
        asc(subscriptions.id),
      );
    return rows.map((row) => feedFiling.of(row));
  }

  /** The person's feed with this id, or undefined when it is not theirs. */
  async getFeed(userId: number, id: number): Promise<Feed | undefined> {
    const [row] = await this.feeds()
      .where(and(eq(subscriptions.id, id), eq(subscriptions.user_id, userId)))
      .limit(1);
    return row && feedFiling.of(row);
  }

  /**
   * Follow the feed at `url`, sharing its source with anyone else following
   * it. `title` names the source when it has no name yet.
   */
  async addFeed(
    userId: number,
    url: string,
    title?: string,
  ): Promise<Feed | undefined> {
    await this.db
      .insert(sources)
      .values({ url, title: title || null })
      .onConflictDoNothing({ target: sources.url });
    const source = await this.db.query.sources.findFirst({
      where: eq(sources.url, url),
    });
    if (!source) {
      return undefined;
    }
    await this.db
      .insert(subscriptions)
      .values({ user_id: userId, source_id: source.id })
      .onConflictDoNothing({
        target: [subscriptions.user_id, subscriptions.source_id],
      });
    return this.getFeedByUrl(userId, url);
  }

  /** The person's feed at `url`, or undefined when they do not follow it. */
  async getFeedByUrl(userId: number, url: string): Promise<Feed | undefined> {
    const [row] = await this.feeds()
      .where(and(eq(sources.url, url), eq(subscriptions.user_id, userId)))
      .limit(1);
    return row && feedFiling.of(row);
  }

  /**
   * Rename, mute, order or file one of the person's feeds. Undefined when it
   * is not theirs. A blank title goes back to the source's own; unmuting
   * clears any time the mute was to run out.
   */
  async updateFeed(
    userId: number,
    id: number,
    changes: FeedChanges,
  ): Promise<Feed | undefined> {
    if (changes.url !== undefined) {
      await this.db
        .insert(sources)
        .values({ url: changes.url })
        .onConflictDoNothing({ target: sources.url });
    }
    const target =
      changes.url === undefined
        ? undefined
        : await this.db.query.sources.findFirst({
            where: eq(sources.url, changes.url),
          });
    const set: Partial<typeof subscriptions.$inferInsert> = {
      ...(changes.title === undefined
        ? {}
        : { title_override: changes.title || null }),
      ...(changes.muted === undefined ? {} : { muted: changes.muted ? 1 : 0 }),
      ...(changes.muted_until === undefined
        ? {}
        : { muted_until: changes.muted_until }),
      ...(changes.muted === false ? { muted_until: null } : {}),
      ...(changes.section_id === undefined
        ? {}
        : { section_id: changes.section_id }),
      ...(changes.section_ids === undefined
        ? {}
        : { section_id: changes.section_ids[0] ?? null }),
      ...(changes.position === undefined ? {} : { position: changes.position }),
      ...(target ? { source_id: target.id } : {}),
      ...(changes.custom_icon === undefined
        ? {}
        : { custom_icon: changes.custom_icon }),
      ...(changes.auto_mark_read_days === undefined
        ? {}
        : { auto_mark_read_days: changes.auto_mark_read_days }),
    };
    if (
      (changes.section_ids !== undefined || changes.section_id !== undefined) &&
      (await this.getFeed(userId, id))
    ) {
      const extra =
        changes.section_ids?.slice(1) ??
        (await this.getFeed(userId, id))!.section_ids.filter(
          (s, index) => index > 0 && s !== changes.section_id,
        );
      await this.db
        .delete(subscriptionSections)
        .where(eq(subscriptionSections.subscription_id, id));
      const sectionIds = [...new Set(extra)];
      if (sectionIds.length > 0) {
        await this.db
          .insert(subscriptionSections)
          .values(
            sectionIds.map((sectionId) => ({
              subscription_id: id,
              section_id: sectionId,
            })),
          )
          .onConflictDoNothing();
      }
    }
    if (Object.keys(set).length > 0) {
      await this.db
        .update(subscriptions)
        .set(set)
        .where(
          and(eq(subscriptions.id, id), eq(subscriptions.user_id, userId)),
        );
    }
    return this.getFeed(userId, id);
  }

  /**
   * File several of the person's feeds under one section (null for none) at
   * once, as NewsBlur moves a selection of feeds into a folder. Their other
   * sections stay. The ids that were not theirs are skipped; the count says
   * how many moved.
   */
  async moveFeeds(
    userId: number,
    ids: readonly number[],
    sectionId: number | null,
  ): Promise<number> {
    // eslint-disable-next-line functional/no-let -- counts as each feed is moved in turn
    let moved = 0;
    // eslint-disable-next-line functional/no-loop-statements -- each feed is looked up and then moved before the next, so the awaits must run in order
    for (const id of new Set(ids)) {
      if (await this.getFeed(userId, id)) {
        await this.updateFeed(userId, id, { section_id: sectionId });
        moved++;
      }
    }
    return moved;
  }

  /** Every source somebody follows: what the daily scrape fetches. */
  async allSources(): Promise<Source[]> {
    return this.db
      .selectDistinct(getTableColumns(sources))
      .from(sources)
      .innerJoin(subscriptions, eq(subscriptions.source_id, sources.id));
  }

  /**
   * The sources somebody follows that are due a fetch: never scheduled, or
   * due before the next five-minute run would see them. Filtered in SQL on
   * `next_fetch_at` (indexed by migration 0034), so a run reads only the due
   * sources, and only the columns the fetch needs. The cutoff is a SQLite
   * datetime text, the same form `next_fetch_at` is stored in.
   */
  async dueSources(): Promise<DueSource[]> {
    const cutoff = new Date(Date.now() + DUE_SLACK_MS)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');
    return this.db
      .select({
        id: sources.id,
        url: sources.url,
        etag: sources.etag,
        last_modified: sources.last_modified,
        last_fetched_at: sources.last_fetched_at,
      })
      .from(sources)
      .where(
        and(
          or(isNull(sources.next_fetch_at), lte(sources.next_fetch_at, cutoff)),
          exists(
            this.db
              .select({ one: sql`1` })
              .from(subscriptions)
              .where(eq(subscriptions.source_id, sources.id)),
          ),
        ),
      );
  }

  /**
   * Point a source at the address its feed moved to for good, forgetting the
   * validators of the old one. When another source already has that address,
   * the two are merged instead: this source's followers follow that one. The
   * id of the source that now stands for the feed.
   */
  async moveSource(sourceId: number, url: string): Promise<number> {
    const taken = await this.db.query.sources.findFirst({
      where: eq(sources.url, url),
    });
    if (taken && taken.id !== sourceId) {
      await this.subscriptions.mergeSource(sourceId, taken.id);
      return taken.id;
    }
    await this.db
      .update(sources)
      .set({ url, etag: null, last_modified: null })
      .where(eq(sources.id, sourceId));
    return sourceId;
  }

  /**
   * Remove a section. By default its feeds stay, filed under their other
   * sections or none, and the sections nested in it move up to its parent.
   * With `unfollowFeeds`, as NewsBlur deletes a folder, the sections nested in
   * it go too, and so does every feed filed only inside them; a feed also
   * filed elsewhere stays there. True when there was one to remove.
   */
  async removeSection(
    userId: number,
    id: number,
    unfollowFeeds = false,
  ): Promise<boolean> {
    const all = await this.subscriptions.listSections(userId);
    if (!all.some((s) => s.id === id)) {
      return false;
    }
    if (!unfollowFeeds) {
      await this.dropSection(userId, id);
      return true;
    }
    const doomed = sectionTree.descendants(all, id);
    // eslint-disable-next-line functional/no-loop-statements -- feeds are removed one after another, so the awaits must run in order
    for (const feed of await this.listFeeds(userId)) {
      if (
        feed.section_ids.length > 0 &&
        feed.section_ids.every((s) => doomed.has(s))
      ) {
        await this.subscriptions.removeFeed(userId, feed.id);
      }
    }
    // eslint-disable-next-line functional/no-loop-statements -- the order is the point: each section is dropped before the one above it
    for (const section of all.filter((s) => doomed.has(s.id)).toReversed()) {
      await this.dropSection(userId, section.id);
    }
    return true;
  }

  /**
   * Delete one section: the sections in it move up to its parent, feeds
   * printed under it move to their next section (or none), and the editions
   * that printed it stop naming it.
   */
  async dropSection(userId: number, id: number): Promise<void> {
    const removed = await this.db
      .delete(sections)
      .where(and(eq(sections.id, id), eq(sections.user_id, userId)))
      .returning({ parent_id: sections.parent_id });
    if (removed.length === 0) {
      return;
    }
    await this.db
      .update(sections)
      .set({ parent_id: removed[0]!.parent_id })
      .where(and(eq(sections.user_id, userId), eq(sections.parent_id, id)));
    // eslint-disable-next-line functional/no-loop-statements -- each feed is updated in turn, so the awaits must run in order
    for (const feed of await this.listFeeds(userId)) {
      if (feed.section_ids.includes(id)) {
        await this.updateFeed(userId, feed.id, {
          section_ids: feed.section_ids.filter((s) => s !== id),
        });
      }
    }
    // eslint-disable-next-line functional/no-loop-statements -- each edition is updated in turn, so the awaits must run in order
    for (const edition of await this.editions.listCustomEditions(userId)) {
      if (edition.section_ids.includes(id)) {
        await this.editions.updateCustomEdition(userId, edition.id, {
          section_ids: edition.section_ids.filter((s) => s !== id),
        });
      }
    }
  }

  /**
   * Distinct edition dates available for a user's feeds, newest first. Muted
   * feeds are out of the paper, so their days do not count.
   */
  async listEditions(userId: number): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ edition: articles.edition })
      .from(articles)
      .innerJoin(subscriptions, eq(articles.source_id, subscriptions.source_id))
      .where(and(eq(subscriptions.user_id, userId), notMuted))
      .orderBy(desc(articles.edition));
    return rows
      .map((r) => r.edition)
      .filter((event2): event2 is string => !!event2);
  }

  /** The ids of the sources a person follows, as a subquery. */
  followed(userId: number) {
    return this.db
      .select({ id: subscriptions.source_id })
      .from(subscriptions)
      .where(eq(subscriptions.user_id, userId));
  }

  /**
   * Articles from the sources a person follows, from every edition, newest
   * first (by storage order, or by publish date with `byDate`). With `q`, only those whose title, summary or body text holds every
   * word, and with `feed`, only those from that one feed. A story a feed keeps
   * publishing is stored again in each day's edition, so only its newest copy
   * is listed. Asks for one more than `limit`, so the caller can tell whether
   * another page follows.
   */
  async searchArticles(
    userId: number,
    {
      q = '',
      before,
      feed,
      feeds,
      domain,
      from,
      to,
      oldest,
      byDate,
      limit,
    }: ArticleQuery,
  ): Promise<ArticleSummary[]> {
    const host = feedFiling.trimDots(domain?.trim().toLowerCase());
    const match = articleSearch.ftsQuery(q);
    const hostLike = (pattern: string) =>
      sql`lower(${articles.url}) like ${pattern}`;
    const published = sql`julianday(coalesce(nullif(${articles.published_at}, ''), ${articles.fetched_at}))`;
    const direction = oldest ? asc : desc;
    const cursorOp = oldest ? sql`>` : sql`<`;
    const dateCursor: SQL | undefined =
      before !== undefined && byDate
        ? sql`(${published}, ${articles.id}) ${cursorOp} (select julianday(coalesce(nullif(c.published_at, ''), c.fetched_at)), c.id from articles as c where c.id = ${before})`
        : undefined;
    const compare = oldest ? gt : lt;
    const idCursor: SQL | undefined =
      before !== undefined && !byDate
        ? compare(articles.id, before)
        : undefined;
    const cursor = dateCursor ?? idCursor;
    const newest = this.db
      .select({ id: sql<number>`max(${articles.id})` })
      .from(articles)
      .groupBy(articles.source_id, articles.url);
    return this.db
      .select(summaryColumns)
      .from(articles)
      .where(
        and(
          inArray(articles.source_id, this.followed(userId)),
          match
            ? sql`${articles.id} IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ${match})`
            : undefined,
          cursor,
          feed === undefined
            ? undefined
            : eq(
                articles.source_id,
                this.db
                  .select({ id: subscriptions.source_id })
                  .from(subscriptions)
                  .where(
                    and(
                      eq(subscriptions.id, feed),
                      eq(subscriptions.user_id, userId),
                    ),
                  ),
              ),
          feeds === undefined
            ? undefined
            : inArray(
                articles.source_id,
                this.db
                  .select({ id: subscriptions.source_id })
                  .from(subscriptions)
                  .where(
                    and(
                      inArray(subscriptions.id, [...feeds]),
                      eq(subscriptions.user_id, userId),
                    ),
                  ),
              ),
          host
            ? or(
                hostLike(`%://${host}/%`),
                hostLike(`%://${host}`),
                hostLike(`%.${host}/%`),
              )
            : undefined,
          from === undefined ? undefined : sql`${articles.edition} >= ${from}`,
          to === undefined ? undefined : sql`${articles.edition} <= ${to}`,
          inArray(articles.id, newest),
        ),
      )
      .orderBy(
        ...(byDate
          ? [direction(published), direction(articles.id)]
          : [direction(articles.id)]),
      )
      .limit(limit + 1);
  }

  /**
   * Up to `limit` stories from the sources the person follows most like this
   * one, best first: those sharing the most words of its title (FTS5 rank),
   * never another copy of the same address (NewsBlur's more-like-this).
   */
  async similarArticles(
    userId: number,
    article: Pick<Article, 'id' | 'url' | 'title'>,
    limit: number,
  ): Promise<ArticleSummary[]> {
    const match = archiveSearch.anyWord(article.title ?? '');
    if (!match) {
      return [];
    }
    return this.db
      .select(summaryColumns)
      .from(articles)
      .innerJoin(
        sql`(SELECT rowid AS hit, rank FROM articles_fts WHERE articles_fts MATCH ${match}) AS fts`,
        sql`fts.hit = ${articles.id}`,
      )
      .where(
        and(
          inArray(articles.source_id, this.followed(userId)),
          ne(articles.url, article.url),
        ),
      )
      .orderBy(sql`fts.rank`, desc(articles.id))
      .limit(limit);
  }

  /**
   * One article with its body text, or undefined when there is none or it is
   * from a source the person does not follow.
   */
  async getArticle(userId: number, id: number): Promise<Article | undefined> {
    const [row] = await this.db
      .select()
      .from(articles)
      .where(
        and(
          eq(articles.id, id),
          inArray(articles.source_id, this.followed(userId)),
        ),
      )
      .limit(1);
    return row;
  }

  /**
   * How many stories each followed source published in the editions of the
   * last 30 days, by subscription id (sources with none count 0).
   */
  async storiesPerMonth(userId: number): Promise<Map<number, number>> {
    const rows = await this.db
      .select({
        feed_id: subscriptions.id,
        count: sql<number>`count(${articles.id})`,
      })
      .from(subscriptions)
      .leftJoin(
        articles,
        and(
          eq(articles.source_id, subscriptions.source_id),
          sql`${articles.edition} >= date('now', '-30 days')`,
        ),
      )
      .where(eq(subscriptions.user_id, userId))
      .groupBy(subscriptions.id);
    return new Map(rows.map((r) => [r.feed_id, r.count]));
  }

  /**
   * Fetch health and recent output of one of the person's feeds, or undefined
   * when it is not theirs. `days` bounds how many editions are counted.
   */
  async feedStatistics(
    userId: number,
    id: number,
    days = 14,
  ): Promise<FeedStatistics | undefined> {
    const feed = await this.getFeed(userId, id);
    if (!feed) {
      return undefined;
    }
    const source = await this.db.query.sources.findFirst({
      where: eq(sources.id, feed.source_id),
    });
    if (!source) {
      return undefined;
    }
    const perEdition = await this.db
      .select({
        edition: articles.edition,
        cutoff: sql<string>`date('now', '-30 day')`,
        count: sql<number>`count(*)`,
      })
      .from(articles)
      .where(eq(articles.source_id, source.id))
      .groupBy(articles.edition);
    const dated = perEdition
      .flatMap((r) =>
        r.edition === null ? [] : [{ date: r.edition, count: r.count }],
      )
      .toSorted((a, b) => (a.date < b.date ? 1 : -Number(a.date > b.date)));
    const rows = dated.slice(0, days);
    const months = Array.from(
      Map.groupBy(dated, (day) => day.date.slice(0, 7)),
      ([month, group]) => ({
        month,
        count: group.reduce((n, day) => n + day.count, 0),
      }),
    ).slice(0, 12);
    const weekdays = new Map(
      Array.from(
        Map.groupBy(
          dated.flatMap(({ date, count }) => {
            const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
            return Number.isNaN(weekday)
              ? []
              : [{ key: String(weekday), count }];
          }),
          (day) => day.key,
        ),
        ([key, group]): [string, number] => [
          key,
          group.reduce((n, day) => n + day.count, 0),
        ],
      ),
    );
    const byHour = await this.db
      .select({
        key: sql<string | null>`strftime('%H', ${articles.published_at})`,
        count: sql<number>`count(*)`,
        archived: sql<number>`coalesce(sum(${articles.body_text} is not null), 0)`,
      })
      .from(articles)
      .where(eq(articles.source_id, source.id))
      .groupBy(sql`strftime('%H', ${articles.published_at})`);
    const hours = new Map(
      byHour.flatMap((r) =>
        r.key === null ? [] : [[r.key, r.count] as const],
      ),
    );
    const totals = {
      total: perEdition.reduce((n, r) => n + r.count, 0),
      recent: perEdition.reduce(
        (n, r) =>
          r.edition !== null && Date.parse(r.edition) >= Date.parse(r.cutoff)
            ? n + r.count
            : n,
        0,
      ),
      archived: byHour.reduce((n, r) => n + r.archived, 0),
    };
    const [followers] = await this.db
      .select({ active: sql<number>`count(*)` })
      .from(subscriptions)
      .where(
        and(eq(subscriptions.source_id, source.id), eq(subscriptions.muted, 0)),
      );
    const history = await this.db
      .select()
      .from(fetchHistory)
      .where(eq(fetchHistory.source_id, source.id))
      .orderBy(desc(fetchHistory.id))
      .limit(FETCH_HISTORY_LIMIT);
    return {
      last_fetched_at: source.last_fetched_at,
      last_error: source.last_error,
      fail_count: source.fail_count,
      update_minutes: source.update_minutes,
      subscribers: source.follower_count,
      active_subscribers: followers?.active ?? 0,
      story_count: totals.total,
      stories_last_month: totals.recent,
      stories_per_day: rows.map((r) => ({
        date: r.date,
        count: r.count,
      })),
      stories_per_month: months,
      average_stories_per_month:
        months.length > 0
          ? Math.round(
              (months.reduce((n, m) => n + m.count, 0) / months.length) * 10,
            ) / 10
          : 0,
      stories_per_weekday: Object.fromEntries(weekdays),
      stories_per_hour: Object.fromEntries(hours),
      fetch_history: history.map((h) => ({
        fetched_at: h.fetched_at,
        ok: h.ok !== 0,
        message: h.message,
        duration_ms: h.duration_ms,
      })),
      next_fetch_at: source.next_fetch_at,
      archive_count: totals.archived,
    };
  }

  /**
   * How many stories each of a person's feeds has kept, by feed id. A story
   * stored again in later editions counts once; a feed with none is absent.
   * Read from the source's `story_count`, which triggers on `articles` keep
   * (migration 0035); it counted every article of every followed source.
   */
  async storyCounts(userId: number): Promise<Map<number, number>> {
    const rows = await this.db
      .select({ id: subscriptions.id, count: sources.story_count })
      .from(subscriptions)
      .innerJoin(sources, eq(sources.id, subscriptions.source_id))
      .where(
        and(eq(subscriptions.user_id, userId), gt(sources.story_count, 0)),
      );
    return new Map(rows.map((r) => [r.id, r.count]));
  }

  /** Every article of one edition, from every source, for clustering. */
  async editionArticles(edition: string): Promise<Clusterable[]> {
    return this.windowArticles(edition, edition);
  }

  /**
   * Every article of the editions from `from` to `to` (YYYY-MM-DD, both
   * included), from every source, for clustering across days.
   */
  async windowArticles(from: string, to: string): Promise<Clusterable[]> {
    return this.db
      .select({
        id: articles.id,
        source_id: articles.source_id,
        title: articles.title,
        summary: articles.summary,
        feed_title: sources.title,
      })
      .from(articles)
      .leftJoin(sources, eq(articles.source_id, sources.id))
      .where(and(gte(articles.edition, from), lte(articles.edition, to)))
      .orderBy(asc(articles.id));
  }

  /**
   * The members of these clusters from sources the person follows, from any
   * edition: the copies a paper names though it does not print them.
   */
  async clusterMembers(
    userId: number,
    clusterIds: readonly number[],
  ): Promise<Article[]> {
    const rows = await Promise.all(
      articleChunks.cut([...new Set(clusterIds)], IN_CHUNK).map(async (part) =>
        this.db
          .select()
          .from(articles)
          .where(
            and(
              inArray(articles.cluster_id, part),
              inArray(articles.source_id, this.followed(userId)),
            ),
          ),
      ),
    );
    return rows.flat();
  }

  /**
   * Sources that people who share a source with this person also follow, and
   * this person does not, most shared first: co-subscription.
   */
  async suggestSources(
    userId: number,
    limit = 10,
  ): Promise<SourceSuggestion[]> {
    const peer = alias(subscriptions, 'peer');
    const theirs = alias(subscriptions, 'theirs');
    return this.db
      .select({
        id: sources.id,
        url: sources.url,
        title: sources.title,
        followers: sql<number>`count(distinct ${theirs.user_id})`,
      })
      .from(subscriptions)
      .innerJoin(
        peer,
        and(
          eq(peer.source_id, subscriptions.source_id),
          ne(peer.user_id, userId),
        ),
      )
      .innerJoin(theirs, eq(theirs.user_id, peer.user_id))
      .innerJoin(sources, eq(sources.id, theirs.source_id))
      .where(
        and(
          eq(subscriptions.user_id, userId),
          notInArray(theirs.source_id, this.followed(userId)),
        ),
      )
      .groupBy(sources.id)
      .orderBy(sql`count(distinct ${theirs.user_id}) desc`, asc(sources.id))
      .limit(limit);
  }

  /**
   * Articles from the person's followed, unmuted sources fetched since
   * `since` (a SQLite time), newest first; with `sourceIds`, only from those
   * sources.
   */
  async briefingArticles(
    userId: number,
    since: string,
    sourceIds?: readonly number[],
  ): Promise<Article[]> {
    const allFeeds = await this.listFeeds(userId);
    const feeds = allFeeds.filter(
      (f) =>
        !f.muted &&
        (sourceIds === undefined || sourceIds.includes(f.source_id)),
    );
    const rows = await Promise.all(
      articleChunks
        .cut([...new Set(feeds.map((f) => f.source_id))], IN_CHUNK)
        .map(async (part) =>
          this.db
            .select()
            .from(articles)
            .where(
              and(
                inArray(articles.source_id, part),
                gte(articles.fetched_at, since),
              ),
            ),
        ),
    );
    return rows.flat().toSorted((a, b) => b.id - a.id);
  }

  /**
   * The person's articles fetched since `since` whose title, summary or text
   * holds every word of `q`, best match first, at most `limit`.
   */
  async searchSince(
    userId: number,
    q: string,
    since: string,
    limit = 10,
  ): Promise<Article[]> {
    const match = articleSearch.ftsQuery(q);
    if (!match) {
      return [];
    }
    return this.db
      .select()
      .from(articles)
      .where(
        and(
          gte(articles.fetched_at, since),
          inArray(articles.source_id, this.followed(userId)),
          sql`${articles.id} IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ${match})`,
        ),
      )
      .orderBy(desc(articles.id))
      .limit(limit);
  }

  /**
   * The other members of an article's cluster that the person can read (from
   * sources they follow), or none when it belongs to no cluster.
   */
  async clusterSiblingIds(
    userId: number,
    articleId: number,
  ): Promise<number[]> {
    const article = await this.getArticle(userId, articleId);
    const clusterId = article?.cluster_id;
    if (clusterId === undefined || clusterId === null) {
      return [];
    }
    const rows = await this.db
      .selectDistinct({ id: articles.id })
      .from(articles)
      .innerJoin(subscriptions, eq(articles.source_id, subscriptions.source_id))
      .where(
        and(
          eq(articles.cluster_id, clusterId),
          eq(subscriptions.user_id, userId),
        ),
      );
    return rows.map((r) => r.id).filter((id) => id !== articleId);
  }

  /**
   * Sources that people who follow the source of the person's feed `feedId`
   * also follow, and the person does not, most shared first, each with its
   * newest headlines. Undefined when the feed is not theirs.
   */
  async similarSources(
    userId: number,
    feedId: number,
    limit = 5,
  ): Promise<SimilarSource[] | undefined> {
    const feed = await this.getFeed(userId, feedId);
    if (!feed) {
      return undefined;
    }
    const peer = alias(subscriptions, 'peer');
    const rows = await this.db
      .select({
        id: sources.id,
        url: sources.url,
        title: sources.title,
        followers: sql<number>`count(distinct ${subscriptions.user_id})`,
      })
      .from(peer)
      .innerJoin(subscriptions, eq(subscriptions.user_id, peer.user_id))
      .innerJoin(sources, eq(sources.id, subscriptions.source_id))
      .where(
        and(
          eq(peer.source_id, feed.source_id),
          ne(peer.user_id, userId),
          notInArray(subscriptions.source_id, this.followed(userId)),
        ),
      )
      .groupBy(sources.id)
      .orderBy(
        sql`count(distinct ${subscriptions.user_id}) desc`,
        asc(sources.id),
      )
      .limit(limit);
    return Promise.all(
      rows.map(async (r) => ({
        ...r,
        followers: r.followers,
        stories: await this.db
          .select({ id: articles.id, title: articles.title })
          .from(articles)
          .where(eq(articles.source_id, r.id))
          .orderBy(desc(articles.id))
          .limit(5),
      })),
    );
  }

  /**
   * The stories of an edition in the person's feeds that a `prompt` classifier
   * has not been asked about yet, at most `limit`, for each such classifier.
   */
  async unscoredPrompts(
    userId: number,
    edition: string,
    limit: number,
  ): Promise<
    { readonly classifier: Classifier; readonly stories: ArticleSummary[] }[]
  > {
    const allClassifiers = await this.filters.listClassifiers(userId);
    const prompts = allClassifiers.filter((c) => c.kind === 'prompt');
    return Promise.all(
      prompts.map(async (classifier) => ({
        classifier,
        stories: await this.db
          .select(summaryColumns)
          .from(articles)
          .where(
            and(
              inArray(articles.source_id, this.followed(userId)),
              eq(articles.edition, edition),
              notInArray(
                articles.id,
                this.db
                  .select({ id: promptScores.article_id })
                  .from(promptScores)
                  .where(eq(promptScores.classifier_id, classifier.id)),
              ),
            ),
          )
          .orderBy(asc(articles.id))
          .limit(limit),
      })),
    );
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
   * Sources anyone follows whose title or address holds `q` (NewsBlur's feed
   * autocomplete), most followed first.
   */
  async searchSources(
    userId: number,
    q: string,
    limit: number,
  ): Promise<RankedSource[]> {
    const escaped = q.replaceAll(SEARCH_SOURCES_PATTERN, (c) => `\\${c}`);
    const like = `%${escaped}%`;
    return this.ranked(
      userId,
      null,
      and(
        or(
          sql`${sources.title} LIKE ${like} ESCAPE '\\'`,
          sql`${sources.url} LIKE ${like} ESCAPE '\\'`,
        ),
      ),
      limit,
    );
  }
}

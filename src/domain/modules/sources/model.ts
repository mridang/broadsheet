/**
 * @packageDocumentation
 *
 * The shapes the sources module works with: a feed address as stored, the
 * columns a fetch reads from it, what a fetch learned, what a feed said about
 * itself, and the backoff limits that decide when a failing feed is tried
 * again. Nothing here does I/O.
 */

import type { sources } from '@/domain/db/schema';

/**
 * A feed address, fetched once for everyone who follows it. The module owns the
 * `sources` table, so its row type comes from there.
 */
export type Source = typeof sources.$inferSelect;

/**
 * A due source, with only the columns a fetch reads. The feeds read model
 * returns these from `dueSources`, so the fetch does not load whole rows.
 */
export type DueSource = Pick<
  Source,
  'id' | 'url' | 'etag' | 'last_modified' | 'last_fetched_at'
>;

/** How many fetches of a source are remembered. */
export const FETCH_HISTORY_LIMIT = 25;

/** What a fetch of a source learned besides its stories. */
export interface FetchOutcome {
  /** Why it failed; absent when it worked. */
  readonly error?: string;
  /** Minutes the server asked to be left alone for (`Retry-After`). */
  readonly retryAfter?: number;
  /** The validators of a successful answer, for the next conditional GET. */
  readonly etag?: string | null;
  readonly lastModified?: string | null;
  /** How long the fetch took, in milliseconds. */
  readonly durationMs?: number;
  /** Minutes until a successful source is due again; due now when absent. */
  readonly nextFetch?: number;
}

/**
 * What a feed says about itself, from its header, as the feed parser reads it.
 * A blank field was not given, and the module stores it as null.
 */
export interface SourceDetails {
  /** The kind of feed, such as `rss`, `atom` or `rdf`. */
  readonly format?: string;
  readonly title: string;
  /** The site the feed belongs to. */
  readonly site_url: string;
  readonly description: string;
  readonly language: string;
  /** When the feed says it last changed, as RFC 3339. */
  readonly updated_at: string;
  /** How often the feed says it changes, in minutes. */
  readonly update_minutes?: number;
  /** The feed's own image, or blank. */
  readonly icon: string;
}

/**
 * One element of a feed's header: its name, attributes, text and children. The
 * module stores the whole header as JSON, so it only needs this shape.
 */
export interface FeedHeaderElement {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly text: string;
  readonly children: readonly FeedHeaderElement[];
}

/** A source due this soon is taken by the run that sees it. */
export const DUE_SLACK_MS = 4 * 60 * 1000;

/**
 * Longest a failing source is left before it is tried again: a week. The
 * backoff of a failing source is capped at this many minutes.
 */
export const MAX_BACKOFF_MINUTES = 7 * 24 * 60;

/**
 * @packageDocumentation
 *
 * What an OPML import is made of: the entries a person sends, the summary of
 * what following them did, and the progress kept while a large import runs in
 * the background. The numbers here are the ones the person sees when they
 * watch an import.
 */

import type { Feed } from '@/domain/shared/shapes';

/** Imports of more feeds than this run in a Workflow, in chunks of this many. */
export const IMPORT_CHUNK = 50;

/** Most feeds one import may carry. */
export const MAX_IMPORT_FEEDS = 500;

/** Where an import is. */
export type ImportStatus = 'running' | 'complete' | 'failed';

/**
 * One feed in an import, as read from the file: its address, its title, its
 * website and the folders it sits in, outermost first.
 */
export interface ImportEntry {
  readonly url: string;
  readonly title?: string;
  /** The feed's website, from `htmlUrl`. */
  readonly site_url?: string;
  /** The folders from the outermost in, empty for none. */
  readonly sections?: readonly string[];
}

/** What an import did. */
export interface ImportSummary {
  /** Feeds newly followed. */
  readonly added: number;
  /** Feeds the person already followed. */
  readonly skipped: number;
  /** Sections created for folders or topics. */
  readonly sections_added: number;
  /** Entries that were not valid feeds, with why. */
  readonly rejected: readonly {
    readonly url: string;
    readonly reason: string;
  }[];
  /** The feeds newly followed, so their first edition can be fetched. */
  readonly feeds: readonly Feed[];
}

/** An import's progress and what it did so far. */
export interface ImportRun {
  readonly id: string;
  readonly status: ImportStatus;
  /** Entries in the file. */
  readonly total: number;
  /** Entries looked at so far. */
  readonly processed: number;
  readonly added: number;
  readonly skipped: number;
  readonly sections_added: number;
  /** Entries that could not be followed, with why. */
  readonly rejected: readonly {
    readonly url: string;
    readonly reason: string;
  }[];
}

/** Where an import has got to, one entry at a time, while its feeds are followed. */
export interface ImportProgress {
  readonly sectionIds: ReadonlyMap<string, number>;
  readonly addresses: ReadonlySet<string>;
  readonly sites: ReadonlySet<string>;
  readonly titles: ReadonlySet<string>;
  readonly added: ReadonlyMap<string, Feed>;
  readonly feeds: readonly Feed[];
  readonly rejected: readonly {
    readonly url: string;
    readonly reason: string;
  }[];
  readonly skipped: number;
  readonly sectionsAdded: number;
}

/**
 * @packageDocumentation
 *
 * What the imports module needs from outside itself: following a chunk of
 * feeds. Following feeds files them under sections and touches the feeds and
 * the subscriptions, so the module does not do it; the app hands in the
 * workflow that does, and the module records what it reports.
 */

import type {
  ImportEntry,
  ImportSummary,
} from '@/domain/modules/imports/model';

/** Follows a batch of entries for one person. */
export interface FeedImporter {
  /**
   * Follow every valid entry the person does not already follow.
   *
   * @param uid - the person the feeds are followed for
   * @param entries - the feeds to follow, in file order
   * @returns what following them did
   */
  run(uid: number, entries: readonly ImportEntry[]): Promise<ImportSummary>;
}

/** The things the imports module asks of the rest of the app. */
export interface ImportsPorts {
  /** The workflow that follows feeds for an import. */
  readonly importer: FeedImporter;
}

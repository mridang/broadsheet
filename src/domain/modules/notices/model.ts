/**
 * @packageDocumentation
 *
 * What a notice says: the words and the address a push carries, which the
 * browser shows and opens when the person taps it. A notice is data; sending it
 * is the push workflow's job.
 */

/** One notice a browser shows: a title, a line of text, a tag that replaces an older notice, and where a tap goes. */
export interface Notice {
  /** The heading the browser shows. */
  readonly title: string;
  /** The line under the heading. */
  readonly body: string;
  /** Notices with the same tag replace each other, so a repeat does not pile up. */
  readonly tag: string;
  /** The address a tap opens. */
  readonly url: string;
}

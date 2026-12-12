/**
 * @packageDocumentation
 *
 * What an Atom feed is made of: the entries a feed reader lists and the feed
 * that holds them, in the shape RFC 4287 gives them. The control characters
 * that XML 1.0 forbids are listed here too, so the escaping and its tests read
 * the same set.
 */

/** One entry of a feed. */
export interface AtomEntry {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly updated: string;
  readonly summary?: string;
  readonly source?: string;
  /** The story's full text, when it was kept. */
  readonly content?: string;
  /** Labels on the entry (a saved story's tags). */
  readonly categories?: readonly string[];
}

/** A whole feed. */
export interface AtomFeed {
  readonly id: string;
  readonly title: string;
  readonly self: string;
  readonly site: string;
  readonly updated: string;
  readonly entries: readonly AtomEntry[];
}

/**
 * The C0 control characters XML 1.0 forbids: every one below U+0020 except
 * tab, newline and carriage return. Held as a string so the pattern is built
 * with `new RegExp` from a value, not written as a literal of control
 * characters.
 */
const XML_FORBIDDEN_RANGES = String.raw`\u0000-\u0008\u000B\u000C\u000E-\u001F`;

/** Matches each character XML 1.0 cannot carry, for removal. */
export const XML_FORBIDDEN_CONTROL = new RegExp(
  `[${XML_FORBIDDEN_RANGES}]`,
  'gu',
);

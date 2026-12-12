/**
 * @packageDocumentation
 *
 * Writes the Atom documents `/feed.xml` serves, and escapes text for XML. The
 * service is stateless and takes no arguments, so a caller builds one where it
 * needs it and does not share it.
 */

import { XML_FORBIDDEN_CONTROL } from '@/domain/modules/atom/model';
import type { AtomEntry, AtomFeed } from '@/domain/modules/atom/model';

/** Atom documents and XML escaping. */
export class AtomService {
  /**
   * Make text safe to put inside an XML element or a quoted attribute. The
   * control characters XML 1.0 cannot carry are dropped first, then the five
   * markup characters become entities.
   *
   * @param text - the text to escape
   * @returns the escaped text
   */
  escapeXml(text: string): string {
    return text
      .replaceAll(XML_FORBIDDEN_CONTROL, '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;');
  }

  /**
   * The text a saved story's highlights carry as an entry's content: each
   * passage quoted, then the saver's note, as NewsBlur's highlights feed shows
   * them.
   *
   * @param highlights - the passages the person marked, in order
   * @param notes - the note the person wrote about the story, if any
   * @returns the passages and note as plain text, separated by blank lines
   */
  highlightsText(highlights: readonly string[], notes: string | null): string {
    return [...highlights.map((h) => `“${h}”`), ...(notes ? [notes] : [])].join(
      '\n\n',
    );
  }

  /**
   * One entry as XML. Its source becomes the author's name, its categories
   * become terms, and a summary or kept text is written only when it is set.
   *
   * @param entry - the entry to write
   * @returns the entry's XML, indented to sit inside a feed
   */
  entryXml(entry: AtomEntry): string {
    return [
      '  <entry>',
      `    <id>${this.escapeXml(entry.id)}</id>`,
      `    <title>${this.escapeXml(entry.title)}</title>`,
      `    <link rel="alternate" href="${this.escapeXml(entry.url)}"/>`,
      `    <updated>${this.escapeXml(entry.updated)}</updated>`,
      ...(entry.source
        ? [`    <author><name>${this.escapeXml(entry.source)}</name></author>`]
        : []),
      ...(entry.categories ?? []).map(
        (term) => `    <category term="${this.escapeXml(term)}"/>`,
      ),
      ...(entry.summary
        ? [`    <summary>${this.escapeXml(entry.summary)}</summary>`]
        : []),
      ...(entry.content
        ? [
            `    <content type="text">${this.escapeXml(entry.content)}</content>`,
          ]
        : []),
      '  </entry>',
    ].join('\n');
  }

  /**
   * The whole feed as an Atom document, ending with a newline. The caller
   * sets the feed's own id, links and last-updated time; each entry is
   * written by `entryXml`.
   *
   * @param feed - the feed and its entries, in the order they should appear
   * @returns the Atom document as text
   */
  atomXml(feed: AtomFeed): string {
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<feed xmlns="http://www.w3.org/2005/Atom">',
      `  <id>${this.escapeXml(feed.id)}</id>`,
      `  <title>${this.escapeXml(feed.title)}</title>`,
      `  <link rel="self" href="${this.escapeXml(feed.self)}"/>`,
      `  <link rel="alternate" href="${this.escapeXml(feed.site)}"/>`,
      `  <updated>${this.escapeXml(feed.updated)}</updated>`,
      ...feed.entries.map((entry) => this.entryXml(entry)),
      '</feed>',
      '',
    ].join('\n');
  }
}

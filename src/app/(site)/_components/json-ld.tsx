import type { ReactElement } from 'react';

/**
 * A structured-data block for search engines. The text is already escaped by
 * the brand module, so it is written as the script's child: React server
 * rendering emits script children verbatim, the same bytes as raw HTML would.
 *
 * @param props.text - the JSON-LD document, serialised and escaped
 * @returns the script element
 */
export function JsonLd({ text }: Readonly<{ text: string }>): ReactElement {
  return <script type="application/ld+json">{text}</script>;
}

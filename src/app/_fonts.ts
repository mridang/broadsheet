/**
 * @packageDocumentation
 *
 * The typefaces and the page frame's own classes: what the root layout puts on
 * `<html>` and `<body>`. Per app, with the same export names in every app, so
 * the layout itself is shared.
 */

import localFont from 'next/font/local';

/** The reading face: the full text of a story, as a CSS variable. */
const sourceSerif = localFont({
  src: [
    {
      path: './fonts/source-serif-4-latin-400-normal.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: './fonts/source-serif-4-latin-600-normal.woff2',
      weight: '600',
      style: 'normal',
    },
    {
      path: './fonts/source-serif-4-latin-700-normal.woff2',
      weight: '700',
      style: 'normal',
    },
    {
      path: './fonts/source-serif-4-latin-900-normal.woff2',
      weight: '900',
      style: 'normal',
    },
    {
      path: './fonts/source-serif-4-latin-400-italic.woff2',
      weight: '400',
      style: 'italic',
    },
    {
      path: './fonts/source-serif-4-latin-600-italic.woff2',
      weight: '600',
      style: 'italic',
    },
    {
      path: './fonts/source-serif-4-latin-700-italic.woff2',
      weight: '700',
      style: 'italic',
    },
    {
      path: './fonts/source-serif-4-latin-900-italic.woff2',
      weight: '900',
      style: 'italic',
    },
  ],
  variable: '--font-source-serif',
});

/** The classes of `<html>`: the font variables. */
export const HTML_CLASS = sourceSerif.variable;

/** The classes of `<body>`: the app's sans; the page colours come from the stylesheet. */
export const BODY_CLASS = 'min-h-full font-sans';

/** Extra attributes for `<html>`: none, as light and dark follow the device. */
export const HTML_ATTRIBUTES: Readonly<Record<string, string>> = {};

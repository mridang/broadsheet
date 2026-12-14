/**
 * @packageDocumentation
 *
 * How this server names itself to assistants: its identity in the `initialize`
 * reply, where that identity is carried in a result's `_meta`, and what it
 * tells an assistant about itself when it connects.
 *
 * It sits apart from `app.ts` because `app.ts` answers what the app lets a
 * caller do — its scopes and its own failures — while this is only who the
 * server says it is.
 */

import { BRAND_DESCRIPTION, BRAND_NAME, BRAND_URL } from '@/app/_brand';

/**
 * Where the server's identity is carried in a result's `_meta`, which the
 * newest protocol revision asks for.
 */
export const SERVER_INFO_META_KEY = 'io.modelcontextprotocol/serverInfo';

/**
 * Icons for connector lists, as absolute HTTPS addresses on this site. The files
 * are in `public/icons` and also back the web app manifest.
 */
const SERVER_ICONS = [
  {
    src: `${BRAND_URL}/icons/icon-192.png`,
    mimeType: 'image/png',
    sizes: ['192x192'],
  },
  {
    src: `${BRAND_URL}/icons/icon-512.png`,
    mimeType: 'image/png',
    sizes: ['512x512'],
  },
] as const;

/** The server's identity in the `initialize` reply. */
export const SERVER_INFO = {
  name: 'broadsheet',
  title: BRAND_NAME,
  version: '1.0.0',
  description: BRAND_DESCRIPTION,
  websiteUrl: BRAND_URL,
  icons: SERVER_ICONS,
} as const;

/** What the server tells an assistant about itself when it connects. */
export const INSTRUCTIONS = [
  `${BRAND_NAME} turns the feeds a person follows into a daily newspaper.`,
  'Use read_paper for today’s edition, search_articles to look through the archive,',
  'and get_article for one story’s full text. Feeds, saves and training change',
  'what the person sees, so only change them when asked.',
].join(' ');

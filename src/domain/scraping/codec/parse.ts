/**
 * @packageDocumentation
 *
 * Dependency-free feed + page parsing: RSS/Atom item extraction, HTML
 * meta scraping (og:image, descriptions, site name), and clean
 * source-name resolution. All regex + string work — no DOM, no deps.
 */
import { decodeEntities } from '@/domain/text/html-entities';

import type { ScrapedItem } from './types';

const DECODE_PATTERN = /<!\[CDATA\[([\s\S]*?)\]\]>/gu;
const DECODE_PATTERN_2 = /\s+/gu;
const HOST_OF_PATTERN = /^www\./u;
const TITLEIZE_PATTERN = /[-_]/gu;
const TITLEIZE_PATTERN_2 = /\b\w/gu;
const PAGE_DESCRIPTION_PATTERN =
  /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/iu;
const IS_BOILERPLATE_PATTERN =
  /Article URL:|Comments URL:|\bPoints:\s|#\s*Comments:/iu;
const EXTRACT_POINTS_PATTERN = /Points:\s*(\d+)/iu;
const XML_TEXT_PATTERN = /&#(x[0-9a-f]+|\d+);/giu;
const XML_TEXT_PATTERN_2 = /^x/iu;
const FEED_HEADER_PATTERN = /<!--[\s\S]*?-->/gu;
const FEED_HEADER_PATTERN_2 = /<\?[\s\S]*?\?>/gu;
const FEED_HEADER_PATTERN_3 = /<!DOCTYPE[^>]*>/giu;
const FEED_HEADER_PATTERN_4 =
  /(?<![\w:.-])([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;
const FEED_FORMAT_OF_PATTERN = /<rdf:RDF[\s>]/iu;
const FEED_FORMAT_OF_PATTERN_2 = /<rss[\s>]/iu;
const FEED_FORMAT_OF_PATTERN_3 = /<feed[\s>]/iu;
const FEED_DETAILS_PATTERN = /<(?:item|entry)[\s>]/iu;
const FEED_DETAILS_PATTERN_2 = /<image[\s>][\s\S]*?<\/image>/giu;
const FEED_DETAILS_PATTERN_3 =
  /<link\b(?=[^>]*\brel=["']alternate["'])[^>]*\bhref=["']([^"']+)["']/iu;
const FEED_DETAILS_PATTERN_4 =
  /<link\b(?![^>]*\brel=)[^>]*\bhref=["']([^"']+)["']/iu;
const FEED_DETAILS_PATTERN_5 = /<image[\s>][\s\S]*?<url>([\s\S]*?)<\/url>/iu;
const FEED_DETAILS_PATTERN_6 = /<feed\b[^>]*\bxml:lang=["']([^"']+)["']/iu;
const BRACKETED_NAME_PATTERN = /\s/u;
const BRACKETED_NAME_PATTERN_3 = /\S/u;
const BRACKETED_NAME_PATTERN_2 = /[\n\r\u2028\u2029]/u;
const ITEM_AUTHOR_PATTERN =
  /<author[^>]*>[\s\S]*?<name[^>]*>([\s\S]*?)<\/name>/iu;
const ITEM_TAGS_PATTERN = /<category[^>]*>([\s\S]*?)<\/category>/giu;
const ITEM_TAGS_PATTERN_2 = /<category[^>]*\bterm=["']([^"']+)["']/giu;
const ITEM_IMAGE_PATTERN = /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/giu;
const ITEM_IMAGE_PATTERN_2 = /^https?:/iu;
const PARSE_FEED_PATTERN = /<item[\s>][\s\S]*?<\/item>/giu;
const PARSE_FEED_PATTERN_2 = /<entry[\s>][\s\S]*?<\/entry>/giu;
const PARSE_FEED_PATTERN_3 = /<link[^>]*href=["']([^"']+)["']/iu;
const ARTICLE_TEXT_PATTERN =
  /<(p|h[2-4]|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/giu;
const ARTICLE_TEXT_PATTERN_2 = /^h/iu;

/** Most items kept from one fetch of a feed: enough for a full archive, not a runaway one. */
const MAX_PER_FEED = 100;

export const decode = (s = ''): string =>
  stripTags(decodeEntities(s.replaceAll(DECODE_PATTERN, '$1')))
    .replaceAll(DECODE_PATTERN_2, ' ')
    .trim();

function tag(block: string, name: string): string {
  const m = new RegExp(
    String.raw`<${name}[^>]*>([\s\S]*?)</${name}>`,
    'iu',
  ).exec(block);
  return m?.[1] ? decode(m[1]) : '';
}

export function hostOf(u: string): string {
  try {
    return new URL(u).hostname.replace(HOST_OF_PATTERN, '');
  } catch {
    return u;
  }
}

const faviconFor = (u: string): string =>
  `https://www.google.com/s2/favicons?sz=64&domain=${hostOf(u)}`;

// ---- clean source names (handover §6 / A.6) ----
const OVERRIDES = new Map([
  ['news.ycombinator.com', 'Hacker News'],
  ['github.com', 'GitHub'],
  ['youtube.com', 'YouTube'],
  ['twitter.com', 'X'],
  ['x.com', 'X'],
]);
const BLOG_PLATFORMS = new Set([
  'blogspot.com',
  'substack.com',
  'medium.com',
  'wordpress.com',
  'github.io',
  'pages.dev',
  'netlify.app',
  'vercel.app',
  'tumblr.com',
]);
const MULTI_TLD = new Set(['co', 'ac', 'org', 'gov', 'com', 'net', 'edu']);
const STRIP_SUB = new Set([
  'www',
  'blog',
  'news',
  'm',
  'en',
  'docs',
  'about',
  'status',
]);

const titleize = (s: string): string =>
  s
    .replaceAll(TITLEIZE_PATTERN, ' ')
    .replaceAll(DECODE_PATTERN_2, ' ')
    .trim()
    .replaceAll(TITLEIZE_PATTERN_2, (c) => c.toUpperCase())
    .slice(0, 40);

export function domainClean(host: string): string {
  const h = host.replace(HOST_OF_PATTERN, '');
  const override = OVERRIDES.get(h);
  if (override) {
    return override;
  }
  const labels = h.split('.');
  const reg2 = labels.slice(-2).join('.');
  if (BLOG_PLATFORMS.has(reg2) && labels.length >= 3) {
    return titleize(labels.at(-3) ?? h);
  }
  const leading = labels.findIndex((label) => !STRIP_SUB.has(label));
  const l = labels.slice(
    Math.max(
      0,
      Math.min(leading === -1 ? labels.length : leading, labels.length - 2),
    ),
  );
  const penultimate = l.at(-2) ?? '';
  const nameLabel =
    l.length >= 3 && MULTI_TLD.has(penultimate) ? l.at(-3) : penultimate;
  return titleize(nameLabel || h);
}

function metaContent(html: string, property: string): string {
  const m =
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']+)["']`,
      'iu',
    ).exec(html) ??
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${property}["']`,
      'iu',
    ).exec(html);
  return m?.[1] ?? '';
}

export function ogImage(html: string, base: string): string {
  const v = ['og:image', 'og:image:url', 'twitter:image']
    .map((p) => metaContent(html, p))
    .find(Boolean);
  if (!v) {
    return '';
  }
  try {
    return new URL(v, base).href;
  } catch {
    return v;
  }
}

export function pageDescription(html: string): string {
  const og =
    metaContent(html, 'og:description') ||
    metaContent(html, 'twitter:description');
  if (og) {
    return decode(og);
  }
  const m = PAGE_DESCRIPTION_PATTERN.exec(html);
  return m?.[1] ? decode(m[1]) : '';
}

export function siteName(html: string): string {
  const v = ['og:site_name', 'application-name']
    .map((p) => metaContent(html, p))
    .find(Boolean);
  return v ? decode(v).slice(0, 40) : '';
}

// hnrss feeds put HN metadata (not article text) in <description>.
export const isBoilerplate = (s: string): boolean =>
  IS_BOILERPLATE_PATTERN.test(s);

/** Pull the HN score out of an hnrss description ("... Points: 374 ..."). */
export function extractPoints(s: string): number {
  const m = EXTRACT_POINTS_PATTERN.exec(s);
  return m?.[1] ? Number(m[1]) : 0;
}

/** One element of a feed's header: its name, attributes, text and children. */
export interface FeedElement {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly text: string;
  readonly children: readonly FeedElement[];
}

/** Decode the five XML entities and numeric references in a text or attribute. */
function xmlText(raw: string): string {
  return raw
    .replaceAll(XML_TEXT_PATTERN, (whole, code: string) => {
      const n = XML_TEXT_PATTERN_2.test(code)
        ? Number.parseInt(code.slice(1), 16)
        : Number(code);

      return n > 0 && n <= 0x10_ff_ff ? String.fromCodePoint(n) : whole;
    })
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

/** Most header elements kept, so a hostile feed cannot grow without bound. */
const MAX_HEADER_ELEMENTS = 500;

/** One attribute of a tag, as `name="value"` or `name='value'`. */
const FEED_ATTRIBUTE = String.raw`\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*')`;

/**
 * One token of feed markup: a CDATA section, an opening, closing or
 * self-closing tag, or a run of text.
 */
export const FEED_TOKEN = [
  String.raw`<!\[CDATA\[([\s\S]*?)\]\]>`,
  String.raw`<(\/?)([\w:.-]+)((?:${FEED_ATTRIBUTE})*)\s*(\/?)>`,
  '([^<]+)',
].join('|');

/**
 * Every element of a feed's header, exactly as the feed gives it: the children
 * of the RSS or RDF `<channel>`, or of the Atom `<feed>`, except its items and
 * entries, each with all its attributes, its text (CDATA unwrapped, entities
 * decoded, whitespace collapsed) and its own children. Nothing is chosen or
 * renamed, so whatever a feed declares is kept. Empty when there is no feed.
 */
export function feedHeader(xml: string): FeedElement[] {
  interface Open {
    name: string;
    attributes: Record<string, string>;
    text: string;
    children: FeedElement[];
  }
  const source = xml
    .replaceAll(FEED_HEADER_PATTERN, '')
    .replaceAll(FEED_HEADER_PATTERN_2, '')
    .replaceAll(FEED_HEADER_PATTERN_3, '');
  const closed = (open: Open): FeedElement => ({
    name: open.name,
    attributes: open.attributes,
    text: open.text.replaceAll(DECODE_PATTERN_2, ' ').trim(),
    children: open.children,
  });
  const initial = {
    stack: [{ name: '', attributes: {}, text: '', children: [] }] as Open[],
    count: 0,
    done: false,
  };
  const parsed = [...source.matchAll(new RegExp(FEED_TOKEN, 'gu'))].reduce(
    (state, m) => {
      if (state.done) {
        return state;
      }
      const top = state.stack.at(-1)!;
      const below = state.stack.slice(0, -1);
      const name = m[3] ?? '';
      if (m[1] !== undefined || m[6] !== undefined) {
        return {
          stack: [
            ...below,
            { ...top, text: top.text + (m[1] ?? xmlText(m[6] ?? '')) },
          ],
          count: state.count,
          done: false,
        };
      }
      if (m[2]) {
        const parent = below.at(-1);
        return state.stack.length > 1 && top.name === name && parent
          ? {
              stack: [
                ...below.slice(0, -1),
                { ...parent, children: [...parent.children, closed(top)] },
              ],
              count: state.count,
              done: false,
            }
          : state;
      }
      const count = state.count + 1;
      if (count > MAX_HEADER_ELEMENTS * 50) {
        return { stack: state.stack, count, done: true };
      }
      const open: Open = {
        name,
        attributes: Object.fromEntries(
          Array.from(
            (m[4] ?? '').matchAll(FEED_HEADER_PATTERN_4),
            (a): [string, string] => [a[1] ?? '', xmlText(a[2] ?? a[3] ?? '')],
          ),
        ),
        text: '',
        children: [],
      };
      return {
        stack: m[5]
          ? [
              ...below,
              {
                ...top,
                children: [...top.children, { ...open, children: [] }],
              },
            ]
          : [...below, top, open],
        count,
        done: false,
      };
    },
    initial,
  );
  const root = parsed.stack.reduceRight((child, parent) => ({
    ...parent,
    children: [...parent.children, closed(child)],
  }));
  const [document] = root.children;
  const container =
    document?.name === 'feed'
      ? document
      : document?.children.find((c) => c.name === 'channel');
  return (container?.children ?? [])
    .filter((c) => c.name !== 'item' && c.name !== 'entry')
    .slice(0, MAX_HEADER_ELEMENTS);
}

/** The kinds of feed this parser reads. */
export type FeedFormat = 'rss' | 'atom' | 'rdf';

/** What a feed says about itself, from its header. Blank fields were not given. */
export interface FeedDetails {
  readonly format?: FeedFormat;
  readonly title: string;
  /** The site the feed belongs to. */
  readonly site_url: string;
  readonly description: string;
  readonly language: string;
  /** When the feed says it last changed, as RFC 3339. */
  readonly updated_at: string;
  /** How often the feed says it changes, in minutes. */
  readonly update_minutes?: number;
  /** The feed's own image (`<image><url>`, `<icon>` or `<logo>`), or blank. */
  readonly icon: string;
}

/** Minutes in one `sy:updatePeriod`. */
const PERIOD_MINUTES = new Map([
  ['hourly', 60],
  ['daily', 1440],
  ['weekly', 10_080],
  ['monthly', 43_200],
  ['yearly', 525_600],
]);

/** An address made absolute against `base`, or blank when it is not one. */
function absolute(href: string, base: string): string {
  try {
    return href ? new URL(href.trim(), base).href : '';
  } catch {
    return '';
  }
}

/** The format a feed's markup declares, or undefined when it declares none. */
function feedFormatOf(xml: string): FeedFormat | undefined {
  if (FEED_FORMAT_OF_PATTERN.test(xml)) {
    return 'rdf';
  }
  if (FEED_FORMAT_OF_PATTERN_2.test(xml)) {
    return 'rss';
  }
  if (FEED_FORMAT_OF_PATTERN_3.test(xml)) {
    return 'atom';
  }
  return undefined;
}

/**
 * Read a feed's header: its format, title, site, description, language, when
 * it last changed, how often it says it changes (`sy:updatePeriod` and
 * `sy:updateFrequency`, else `ttl`) and its image (`<image><url>`, `<icon>` or
 * `<logo>`).
 */
export function feedDetails(xml: string, feedUrl: string): FeedDetails {
  const format = feedFormatOf(xml);
  const head = xml.split(FEED_DETAILS_PATTERN, 1)[0] ?? '';
  const withoutImage = head.replaceAll(FEED_DETAILS_PATTERN_2, '');
  const alternate =
    FEED_DETAILS_PATTERN_3.exec(head)?.[1] ??
    FEED_DETAILS_PATTERN_4.exec(head)?.[1] ??
    '';
  const siteUrl = absolute(tag(withoutImage, 'link') || alternate, feedUrl);
  const changed =
    tag(head, 'lastBuildDate') ||
    tag(withoutImage, 'pubDate') ||
    tag(withoutImage, 'updated') ||
    tag(withoutImage, 'dc:date');
  const date = changed ? new Date(changed) : null;
  const period = PERIOD_MINUTES.get(tag(head, 'sy:updatePeriod').toLowerCase());
  const frequency = Number(tag(head, 'sy:updateFrequency') || 1);
  const ttl = Number(tag(head, 'ttl'));
  const cadence =
    period && frequency > 0 ? Math.round(period / frequency) : undefined;
  const updateMinutes = cadence ?? (ttl > 0 ? ttl : undefined);
  const image =
    FEED_DETAILS_PATTERN_5.exec(head)?.[1] ??
    (tag(head, 'icon') || tag(head, 'logo'));
  return {
    ...(format ? { format } : {}),
    title: tag(withoutImage, 'title'),
    site_url: siteUrl,
    description: (
      tag(withoutImage, 'description') || tag(head, 'subtitle')
    ).slice(0, 500),
    language:
      tag(head, 'language') || (FEED_DETAILS_PATTERN_6.exec(head)?.[1] ?? ''),
    updated_at: date && !Number.isNaN(date.getTime()) ? date.toISOString() : '',
    ...(updateMinutes ? { update_minutes: updateMinutes } : {}),
    icon: absolute(decode(image), feedUrl),
  };
}

/** Longest author name and tag kept, and most tags kept per item. */
const MAX_AUTHOR = 120;
const MAX_TAG = 60;
const MAX_TAGS = 20;

/**
 * The name in brackets of an RSS author such as `mail@x (Name)`, else the
 * text itself. Reads what `^\S+@\S+\s*\((.+)\)$` captures, without a regex:
 * the opening bracket is the last one that follows an `@` in the first word
 * (or starts the word after it), and the text must end in `)`.
 */
export function bracketedName(raw: string): string {
  const word = raw.search(BRACKETED_NAME_PATTERN);
  const end = word === -1 ? raw.length : word;
  const at = raw.indexOf('@', 1);
  const closed = raw.endsWith(')');
  if (at === -1 || at + 2 > end || !closed) {
    return raw.trim();
  }
  const spaces = raw.slice(end).search(BRACKETED_NAME_PATTERN_3);
  const gap = spaces === -1 ? raw.length : end + spaces;
  const opens = [
    gap,
    ...Array.from({ length: end - at - 2 }, (_, index) => end - 1 - index),
  ];
  const open = opens.find(
    (index) =>
      raw.charAt(index) === '(' &&
      index + 2 < raw.length &&
      !BRACKETED_NAME_PATTERN_2.test(raw.slice(index + 1, -1)),
  );
  return open === undefined ? raw.trim() : raw.slice(open + 1, -1).trim();
}

/**
 * Who wrote an item: Atom's `<author><name>`, then `dc:creator`, then RSS
 * `<author>` (often `mail@x (Name)`, where the name in brackets is kept).
 */
export function itemAuthor(block: string): string {
  const atom = ITEM_AUTHOR_PATTERN.exec(block);
  const named = bracketedName;
  const many = (name: string): string[] =>
    [
      ...block.matchAll(
        new RegExp(String.raw`<${name}[^>]*>([\s\S]*?)</${name}>`, 'giu'),
      ),
    ].flatMap((m) => {
      const author = named(decode(m[1] ?? ''));
      return author ? [author] : [];
    });
  const creators = many('dc:creator');
  const fallback = creators.length > 0 ? creators : many('author');
  const names = atom?.[1] ? [decode(atom[1])] : fallback;
  return [...new Set(names)].join(', ').slice(0, MAX_AUTHOR);
}

/** An item's categories: RSS `<category>` text and Atom `term`s, deduplicated. */
export function itemTags(block: string): string[] {
  const found = [ITEM_TAGS_PATTERN, ITEM_TAGS_PATTERN_2]
    .flatMap((pattern) => [...block.matchAll(pattern)])
    .flatMap((m) => {
      const tagText = decode(m[1] ?? '').slice(0, MAX_TAG);
      return tagText ? [tagText] : [];
    });
  return [...new Set(found)].slice(0, MAX_TAGS);
}

/** The attribute `name` of a tag's opening text, entity-decoded. */
function attribute(opening: string, name: string): string {
  const m = new RegExp(
    String.raw`\b${name}\s*=\s*(?:"([^"]*)"|'([^']*)')`,
    'iu',
  ).exec(opening);
  return xmlText(m?.[1] ?? m?.[2] ?? '').trim();
}

/** Whether a tag's `type`/`medium` says it is a picture, or says nothing. */
const isPicture = (opening: string): boolean => {
  const type = attribute(opening, 'type').toLowerCase();
  const medium = attribute(opening, 'medium').toLowerCase();
  return type ? type.startsWith('image/') : !medium || medium === 'image';
};

/**
 * An item's picture as NewsBlur finds it: an image `<enclosure>`, else
 * `<media:content>`, else `<media:thumbnail>`, else the first `<img>` of its
 * content. Made absolute against `base`; blank when there is none.
 */
export function itemImage(block: string, base: string): string {
  const urls = (name: string, pictures: boolean): string[] =>
    [
      ...block.matchAll(new RegExp(String.raw`<${name}\b([^>]*)>`, 'giu')),
    ].flatMap((m) => {
      const opening = m[1] ?? '';
      return !pictures || isPicture(opening) ? [attribute(opening, 'url')] : [];
    });
  const content = `${block}${xmlText(block)}`.replaceAll(DECODE_PATTERN, '$1');
  const found = [
    ...urls('enclosure', true),
    ...urls('media:content', true),
    ...urls('media:thumbnail', false),
    ...Array.from(content.matchAll(ITEM_IMAGE_PATTERN), (m) =>
      xmlText(m[1] ?? '').trim(),
    ),
  ];
  return (
    found
      .map((href) => absolute(href, base))
      .find((url) => ITEM_IMAGE_PATTERN_2.test(url)) ?? ''
  );
}

/** Minimal RSS 2.0 + Atom parser. */
export function parseFeed(xml: string, feedUrl: string) {
  const title = tag(xml, 'title') || hostOf(feedUrl);
  const blocks =
    xml.match(PARSE_FEED_PATTERN) ?? xml.match(PARSE_FEED_PATTERN_2) ?? [];
  const items = blocks.flatMap((b): ScrapedItem[] => {
    const link = tag(b, 'link') || (PARSE_FEED_PATTERN_3.exec(b)?.[1] ?? '');
    if (!link) {
      return [];
    }
    const pub =
      tag(b, 'pubDate') ||
      tag(b, 'published') ||
      tag(b, 'updated') ||
      tag(b, 'dc:date');
    const date = pub ? new Date(pub) : null;
    const text = (
      tag(b, 'description') ||
      tag(b, 'summary') ||
      tag(b, 'content') ||
      ''
    ).slice(0, 1200);
    const points = extractPoints(text);
    const summary = isBoilerplate(text) ? '' : text;
    const comments = tag(b, 'comments').trim();
    const guid = tag(b, 'guid') || tag(b, 'id');
    return [
      {
        ...(comments ? { comments_url: comments } : {}),
        ...(guid ? { guid } : {}),
        title: tag(b, 'title') || link,
        url: link.trim(),
        summary,
        published_at:
          date && !Number.isNaN(date.getTime()) ? date.toISOString() : '',
        source: domainClean(hostOf(link)),
        favicon: faviconFor(link),
        image: itemImage(b, link.trim()),
        points,
        author: itemAuthor(b),
        tags: itemTags(b),
      },
    ];
  });
  return { title, items: items.slice(0, MAX_PER_FEED) };
}

/** Longest body text kept for one article, in characters. */
const MAX_BODY = 60_000;

/** Elements that never hold the story: code, chrome, navigation and forms. */
const NOT_STORY =
  /<(script|style|noscript|svg|template|nav|header|footer|aside|form|iframe|button)\b[\s\S]*?<\/\1>/giu;

/** The inside of the first `<name>` element, or undefined when there is none. */
function region(html: string, name: string): string | undefined {
  return new RegExp(String.raw`<${name}\b[^>]*>([\s\S]*)</${name}>`, 'iu').exec(
    html,
  )?.[1];
}

/**
 * The readable text of an article page: its paragraphs, subheadings, list
 * items and quotes, from the `<article>` (else `<main>`, else `<body>`), as
 * plain text with a blank line between blocks. Navigation, scripts and other
 * page furniture are dropped. Empty when the page has no paragraphs.
 */
export function articleText(html: string): string {
  const clean = html
    .replaceAll(FEED_HEADER_PATTERN, '')
    .replaceAll(NOT_STORY, '');
  const body =
    region(clean, 'article') ??
    region(clean, 'main') ??
    region(clean, 'body') ??
    clean;
  const blocks = [...body.matchAll(ARTICLE_TEXT_PATTERN)].flatMap((m) => {
    const heading = ARTICLE_TEXT_PATTERN_2.test(m[1] ?? '');
    const raw = decode(m[2] ?? '');
    const text = heading ? withoutPermalink(raw) : raw;
    const keeps = heading ? !!text : text.split(' ').length >= 4;
    return keeps ? [text] : [];
  });
  return blocks.join('\n\n').slice(0, MAX_BODY);
}

const GRAPHEMES = new Intl.Segmenter();

/** Drops the permalink glyph many sites put at either end of a heading (`#`, `¶`, `§`), then trims it. */
function withoutPermalink(heading: string): string {
  const glyph = (c: string | undefined) => c !== undefined && '#¶§'.includes(c);
  const chars = Array.from(GRAPHEMES.segment(heading), (g) => g.segment);
  const lead = chars.findIndex((c) => !glyph(c));
  const start = lead === -1 ? chars.length : lead;
  const last = chars.findLastIndex((c) => !glyph(c));
  return chars
    .slice(start, last + 1)
    .join('')
    .trim();
}

/** Removes every `<...>` run of one or more characters; same as `replaceAll(/<[^>]+>/g, '')`, in linear time. */
function stripTags(html: string): string {
  const parts = html.split('>');
  const last = parts.length - 1;
  return parts
    .map((part, index) => {
      const open = part.indexOf('<');
      if (index < last && open !== -1 && open < part.length - 1) {
        return part.slice(0, open);
      }
      return index < last ? `${part}>` : part;
    })
    .join('');
}

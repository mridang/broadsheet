/**
 * @packageDocumentation
 *
 * The response headers every page and API answer carries: browser security
 * settings and caching rules. They are applied in one place, the Worker entry
 * (`src/worker.ts`), so a new route can't forget them. Static files bypass the
 * Worker, so `public/_headers` repeats the same security headers for them (a
 * test keeps the two in step).
 */

import { REPORTING_ENDPOINTS } from './reporting';
import {
  OPEN_FILES,
  PAGE_CACHE_RULES,
  PUBLIC_PAGES,
  RARELY_CHANGING,
} from './site';

/** Security headers for every response. */
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'Permissions-Policy':
    'accelerometer=(), autoplay=(), camera=(), clipboard-read=(), clipboard-write=(), cross-origin-isolated=(), display-capture=(), encrypted-media=(), fullscreen=(self), gamepad=(), geolocation=(), gyroscope=(), hid=(), idle-detection=(), interest-cohort=(), keyboard-map=(), magnetometer=(), microphone=(self), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), sync-xhr=(), unload=(), usb=(), web-share=(), xr-spatial-tracking=()',
  'X-DNS-Prefetch-Control': 'off',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Content-Security-Policy':
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  'Origin-Agent-Cluster': '?1',
  'Cross-Origin-Opener-Policy': 'same-origin',
} satisfies Readonly<Record<string, string>>;

/** The `Cross-Origin-Resource-Policy` for a path. */
export function resourcePolicyFor(pathname: string): string {
  return OPEN_FILES.test(pathname) ? 'cross-origin' : 'same-site';
}

/**
 * The `Cross-Origin-Opener-Policy` for a path. Everywhere but one place it cuts
 * other windows off from this one. The approval screen is the exception: an
 * assistant that opens it in a popup finishes sign-in through the window that
 * opened it, and `same-origin` would sever that link the moment the popup
 * lands here. The screen holds nothing a window that opened it could read.
 */
export function openerPolicyFor(pathname: string): string {
  return pathname === '/oauth/authorize'
    ? 'unsafe-none'
    : SECURITY_HEADERS['Cross-Origin-Opener-Policy'];
}

/** One response header: its name and value. */
type HeaderPair = [string, string];

/**
 * A copy of `headers` with each of `replacements` set, replacing any header of
 * the same name. The original is left as it was (a `Response` from the app is
 * read-only anyway).
 */
export function replacingHeaders(
  headers: Headers,
  replacements: Readonly<Record<string, string>>,
): Headers {
  const names = new Set(Object.keys(replacements).map((n) => n.toLowerCase()));
  const kept: HeaderPair[] = [...headers].filter(([name]) => !names.has(name));
  return new Headers([...kept, ...Object.entries(replacements)]);
}

/** Tells crawlers not to index a page or follow its links. */
const NOINDEX: HeaderPair = ['X-Robots-Tag', 'noindex, nofollow'];

/** Cache rules for the few responses that want something other than the default. */
function cacheControlFor(
  pathname: string,
  response: Response,
  rules: Readonly<Record<string, string>>,
): string | null {
  const own = Object.hasOwn(rules, pathname) ? rules[pathname] : undefined;
  if (own !== undefined) {
    return own;
  }
  if (RARELY_CHANGING.has(pathname)) {
    return 'public, max-age=86400, stale-while-revalidate=604800';
  }
  const type = response.headers.get('content-type') ?? '';
  const isPage = type.startsWith('text/html');
  const ours = !pathname.startsWith('/api/') && !pathname.startsWith('/oauth/');
  if (isPage && ours) {
    return 'private, no-cache';
  }
  return null;
}

/**
 * The response with the site's security headers added and, where it has one, a
 * better cache rule. Responses that set their own security headers (the
 * sign-in approval page) keep them.
 */
export function applyResponseHeaders(
  request: Request,
  response: Response,
  pageCacheRules: Readonly<Record<string, string>> = PAGE_CACHE_RULES,
): Response {
  if (response.status === 101 || response.webSocket) {
    return response;
  }
  const { pathname } = new URL(request.url);
  const present = response.headers;
  const leftAlone = PUBLIC_PAGES.has(pathname) || OPEN_FILES.test(pathname);
  const candidates: HeaderPair[] = [
    ...Object.entries(SECURITY_HEADERS).map(([name, value]): HeaderPair => [
      name,
      name === 'Cross-Origin-Opener-Policy' ? openerPolicyFor(pathname) : value,
    ]),
    ['Cross-Origin-Resource-Policy', resourcePolicyFor(pathname)],
    ['Reporting-Endpoints', REPORTING_ENDPOINTS],
    ...(leftAlone ? [] : [NOINDEX]),
  ];
  const defaults = candidates.filter(([name]) => !present.has(name));
  const cache = cacheControlFor(pathname, response, pageCacheRules);
  const replacing: HeaderPair[] = cache ? [['Cache-Control', cache]] : [];
  const kept: HeaderPair[] = [...present].filter(
    ([name]) => replacing.length === 0 || name !== 'cache-control',
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: new Headers([...kept, ...defaults, ...replacing]),
  });
}

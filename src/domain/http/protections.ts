/**
 * @packageDocumentation
 *
 * What this app protects its responses with: the `WebShell` of `lib/web` set
 * up with this app's own places (the pictures it loads, the pages and files it
 * makes public, the consent screen) and the cache rules for its pages. This is
 * the one place the app's facts meet the libraries; the libraries know nothing
 * of them. The standard files take the same values as the Next routes that
 * serve them (`robots.ts`, `sitemap.ts`, `manifest.ts`, `_security-txt.ts`),
 * all from `_brand.ts`.
 */

import { EdgeLimiter } from '@/lib/cloudflare';
import { WebShell } from '@/lib/web';
import {
  BACKGROUND_COLOR,
  BRAND_SHORT_NAME,
  BRAND_URL,
  CRAWLABLE_PATHS,
  MANIFEST_CATEGORIES,
  MANIFEST_DESCRIPTION,
  MANIFEST_EXTRAS,
  MANIFEST_NAME,
  PRIVATE_PATHS,
  SECURITY_CONTACT,
  SECURITY_POLICY_URL,
  SITEMAP_PAGES,
  THEME_COLOR,
} from '@/app/_brand';
import { HealthService } from '@/domain/modules/health';
import { SITE_NAME } from '@/domain/modules/brand';
import { CSP_REPORT_PATH } from './reporting';
import { EDGE_LIMITS } from './extras';
import {
  CACHED_QUERY_PARAMS,
  EDGE_CACHED_PAGES,
  EDGE_TTL_SECONDS,
  EXTRA_DIRECTIVES,
  EXTRA_IMG_SOURCES,
  OPEN_FILES,
  PAGE_CACHE_RULES,
  PUBLIC_PAGES,
  RARELY_CHANGING,
} from './site';
import type { AssetRule } from '@/lib/web';
import type { EdgeLimitEnv } from '@/lib/cloudflare';

/**
 * The consent screen. An assistant that opens it in a popup finishes sign-in
 * through the window that opened it, and its form is answered with a redirect
 * to the client's address, so it needs a policy and an opener rule of its own.
 */
export const APPROVAL_PATH = '/oauth/consent';

/**
 * The static files the Worker serves itself, and the headers each carries. The
 * same paths are listed in `wrangler.jsonc` (`assets.run_worker_first`). The
 * icons and the install screenshots are also loaded by other sites and the
 * browser's install dialog on purpose.
 */
export const APP_ASSET_RULES: readonly AssetRule[] = [
  {
    pattern: '/icons/*',
    cacheControl: 'public, max-age=86400',
    crossOriginResourcePolicy: 'cross-origin',
  },
  { pattern: '/sw.js', cacheControl: 'no-cache' },
];

/** The shell of this app: its policy, headers, cache rules and limits, set up once. */
export const APP_SHELL = WebShell.configure<
  EdgeLimitEnv & {
    readonly CF_VERSION_METADATA?: { readonly id?: string };
    readonly DB?: unknown;
    readonly ASSETS?: { fetch(request: Request): Promise<Response> };
  }
>({
  reportPath: CSP_REPORT_PATH,
  policy: {
    imgSources: EXTRA_IMG_SOURCES,
    extraDirectives: EXTRA_DIRECTIVES,
    redirectingFormPaths: [APPROVAL_PATH],
  },
  headers: {
    openFiles: OPEN_FILES,
    publicPages: PUBLIC_PAGES,
    openerPaths: [APPROVAL_PATH],
  },
  edgeCache: {
    pages: EDGE_CACHED_PAGES,
    queryParams: CACHED_QUERY_PARAMS,
    ttlSeconds: EDGE_TTL_SECONDS,
    sessionCookie: EDGE_LIMITS.sessionCookie,
    siteName: SITE_NAME,
  },
  cacheControl: {
    rules: PAGE_CACHE_RULES,
    rarelyChanging: RARELY_CHANGING,
    uncachedPrefixes: ['/api/', '/oauth/', '/api/auth/'],
  },
  files: {
    origin: BRAND_URL,
    robots: { allow: CRAWLABLE_PATHS, disallow: PRIVATE_PATHS },
    sitemap: SITEMAP_PAGES,
    manifest: {
      name: MANIFEST_NAME,
      shortName: BRAND_SHORT_NAME,
      description: MANIFEST_DESCRIPTION,
      themeColor: THEME_COLOR,
      backgroundColor: BACKGROUND_COLOR,
      categories: MANIFEST_CATEGORIES,
      extras: MANIFEST_EXTRAS,
    },
    security: { contact: SECURITY_CONTACT, policy: SECURITY_POLICY_URL },
  },
  health: {
    database: (env) => Boolean(env.DB),
    check: async () => new HealthService().check(),
  },
  limiter: new EdgeLimiter({ limits: EDGE_LIMITS }),
});

/** The policy, headers and nonces of this app's responses. */
export const APP_SECURITY = APP_SHELL.parts.security;

/** What the edge keeps a copy of, and under what key. */
export const APP_EDGE_CACHE = APP_SHELL.parts.edgeCache;

/** The cache rules of this app's pages. */
export const APP_CACHE_CONTROL = APP_SHELL.parts.cacheControl;

/** Which requests are over their limit. */
export const APP_EDGE_LIMITER = APP_SHELL.parts.limiter!;

/** The standard files the Worker answers itself. */
export const APP_FILES = APP_SHELL.parts.files!;

/** Answers `GET /health`. */
export const APP_HEALTH = APP_SHELL.parts.health!;

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';

import { z } from 'zod';
import { HeadingsRepository, HeadingsService } from '@/domain/modules/headings';

import { SESSION_COOKIE } from '@/domain/auth/app';
import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { ImportsRepository, ImportsService } from '@/domain/modules/imports';
import {
  SubscriptionsRepository,
  SubscriptionsService,
} from '@/domain/modules/subscriptions';
import { FeedsReadModel, ImportFeeds } from '@/domain/workflows';
import { isMember } from '@/domain/shared/members';
import { isObject } from '@/domain/shared/json';
import { APP_MIGRATIONS } from './helpers/db/migrations';
import { installCloudflareContext, sqliteD1 } from './helpers/db/sqlite-d1';
import {
  SESSION_SECRET,
  fakeCookies,
  jar,
  tokenFor,
} from './domain/auth/auth-test-kit';

const collator = new Intl.Collator();

const MODULE_PATTERN = /\.ts$/u;
const MODULE_PATTERN_2 = /\/?route$/u;
const MODULE_PATTERN_3 = /\[([a-z_]+)\]/gu;
const VIOLATIONS_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const IS_OPEN_API_3_1_AND_PATTERN = /^3\.1\./u;
const NAMES_ITS_PATHS_AS_PATTERN = /^([a-z]+|\{[a-z_]+\})$/u;
const DESCRIBES_EVERY_OPERATION_FULLY_PATTERN = /^[a-z][A-Za-z0-9]+$/u;
const DESCRIBES_EVERY_OPERATION_FULLY_PATTERN_2 = /\{([a-z_]+)\}/gu;
const CHECK_MEMBERS_PATTERN = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/u;

// The sign-out routes read the session through Next's request cookies.
// eslint-disable-next-line tslop/no-module-mocking -- the module reads the runtime (cookies or the Cloudflare context), which a test cannot supply, so the test replaces it before importing the code under test
jest.unstable_mockModule('next/headers', () => ({ cookies: fakeCookies }));

/*
 * openapi.json is the contract of the REST API under /api. This test ties it
 * to the controllers so neither can drift: every route is an operation and
 * every operation a route; every operation says who may call it and the
 * controller agrees; valid and invalid requests end in a documented status,
 * with an RFC 9457 problem for every error; and what the controllers answer
 * fits the schemas of the spec.
 */

type Json = { [key: string]: unknown };
type Handler = (request: Request, context?: unknown) => Promise<Response>;

type Parameter = {
  name: string;
  in: 'path' | 'query' | 'header';
  required?: boolean;
  schema?: Json;
};

interface Operation {
  operationId: string;
  tags?: string[];
  summary: string;
  security?: Json[];
  parameters?: Json[];
  requestBody?: Json;
  responses: Record<string, Json>;
}

/** An object member of the document, or an empty one when it is not an object. */
const objectOf = (value: unknown): Json => (isObject(value) ? value : {});

/** A list member of the document, or an empty one when it is not a list. */
const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

/** A list of strings member of the document, without anything else in it. */
const stringsOf = (value: unknown): string[] =>
  listOf(value).filter((member) => typeof member === 'string');

/** The JSON types a schema names: one string, or a list of them. */
const typeNamesOf = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : stringsOf(value);

/** Whether a member of a path is an operation the contract can describe. */
const isOperation = (value: unknown): value is Operation =>
  isObject(value) &&
  typeof value['operationId'] === 'string' &&
  typeof value['summary'] === 'string' &&
  isObject(value['responses']);

/** Whether a member of an operation is a parameter with a place and a name. */
const isParameter = (value: Json): value is Parameter =>
  typeof value['name'] === 'string' &&
  isMember(['path', 'query', 'header'], value['in']);

/** The parts of the document the tests read. */
const SPEC = z.looseObject({
  openapi: z.string(),
  info: z.record(z.string(), z.unknown()),
  tags: z.array(z.looseObject({ name: z.string() })),
  security: z.array(z.record(z.string(), z.unknown())).optional(),
  paths: z.record(z.string(), z.record(z.string(), z.unknown())),
  components: z.record(
    z.string(),
    z.record(z.string(), z.record(z.string(), z.unknown())),
  ),
});

const spec = SPEC.parse(
  JSON.parse(
    await readFile(new URL('../openapi.json', import.meta.url), 'utf8'),
  ),
);

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/** The routes under /api that are kept on purpose and are not in the contract. */
const ALIASES = new Set([
  // The old WebSub callback, kept for hubs subscribed before it moved to
  // /webhooks/sources/{id}.
  'GET /api/sources/{id}/pushes',
  'POST /api/sources/{id}/pushes',
]);

/** The prefixes of everything that is not REST and so is not in the spec. */
const NOT_REST = [
  '/api/auth',
  '/auth',
  '/oauth',
  '/.well-known',
  '/mcp',
  '/webhooks',
  '/events',
  '/img',
  '/health',
  '/feed.xml',
  '/csp',
];

const operations = new Map<string, Operation & { path: string }>();
for (const [route, item] of Object.entries(spec.paths)) {
  for (const method of METHODS) {
    const op = item[method];
    if (isOperation(op)) {
      operations.set(`${method.toUpperCase()} ${route}`, {
        ...op,
        path: route,
      });
    }
  }
}

const API = path.join(process.cwd(), 'src/app/api');

const routeFiles = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      if (entry.isDirectory()) {
        return routeFiles(path.join(dir, entry.name));
      }
      return entry.name === 'route.ts' ? [path.join(dir, entry.name)] : [];
    }),
  );
  return nested.flat();
};

/** Every `METHOD /path` a route under src/app/api exports, with its handler. */
const handlers = new Map<string, Handler>();

/**
 * The route modules under src/app/api, loaded on demand. A route added without a
 * line here fails the test below, so none can escape the contract.
 */
const ROUTES = new Map<string, () => Promise<Record<string, unknown>>>(
  Object.entries({
    'auth/[...all]/route': async () => import('@/app/api/auth/[...all]/route'),
    'articles/[id]/answers/route': async () =>
      import('@/app/api/articles/[id]/answers/route'),
    'articles/[id]/emails/route': async () =>
      import('@/app/api/articles/[id]/emails/route'),
    'articles/[id]/extractions/route': async () =>
      import('@/app/api/articles/[id]/extractions/route'),
    'articles/[id]/route': async () => import('@/app/api/articles/[id]/route'),
    'articles/[id]/similar/route': async () =>
      import('@/app/api/articles/[id]/similar/route'),
    'articles/route': async () => import('@/app/api/articles/route'),
    'conversations/[id]/messages/route': async () =>
      import('@/app/api/conversations/[id]/messages/route'),
    'conversations/[id]/route': async () =>
      import('@/app/api/conversations/[id]/route'),
    'conversations/route': async () => import('@/app/api/conversations/route'),
    'conversations/suggestions/route': async () =>
      import('@/app/api/conversations/suggestions/route'),
    'editions/[id]/issues/[date]/route': async () =>
      import('@/app/api/editions/[id]/issues/[date]/route'),
    'editions/[id]/route': async () => import('@/app/api/editions/[id]/route'),
    'editions/route': async () => import('@/app/api/editions/route'),
    'editions/self/briefings/[id]/route': async () =>
      import('@/app/api/editions/self/briefings/[id]/route'),
    'editions/self/briefings/route': async () =>
      import('@/app/api/editions/self/briefings/route'),
    'editions/self/issues/[date]/route': async () =>
      import('@/app/api/editions/self/issues/[date]/route'),
    'editions/self/issues/route': async () =>
      import('@/app/api/editions/self/issues/route'),
    'feeds/[id]/refreshes/route': async () =>
      import('@/app/api/feeds/[id]/refreshes/route'),
    'feeds/[id]/route': async () => import('@/app/api/feeds/[id]/route'),
    'feeds/[id]/similar/route': async () =>
      import('@/app/api/feeds/[id]/similar/route'),
    'feeds/[id]/statistics/route': async () =>
      import('@/app/api/feeds/[id]/statistics/route'),
    'feeds/conversions/route': async () =>
      import('@/app/api/feeds/conversions/route'),
    'feeds/imports/[id]/route': async () =>
      import('@/app/api/feeds/imports/[id]/route'),
    'feeds/imports/route': async () => import('@/app/api/feeds/imports/route'),
    'feeds/moves/route': async () => import('@/app/api/feeds/moves/route'),
    'feeds/recommendations/[id]/route': async () =>
      import('@/app/api/feeds/recommendations/[id]/route'),
    'feeds/recommendations/route': async () =>
      import('@/app/api/feeds/recommendations/route'),
    'feeds/refreshes/route': async () =>
      import('@/app/api/feeds/refreshes/route'),
    'feeds/removals/route': async () =>
      import('@/app/api/feeds/removals/route'),
    'feeds/route': async () => import('@/app/api/feeds/route'),
    'feeds/suggestions/route': async () =>
      import('@/app/api/feeds/suggestions/route'),
    'feeds/trending/route': async () =>
      import('@/app/api/feeds/trending/route'),
    'news/topics/route': async () => import('@/app/api/news/topics/route'),
    'podcasts/route': async () => import('@/app/api/podcasts/route'),
    'push/configuration/route': async () =>
      import('@/app/api/push/configuration/route'),
    'sections/[id]/route': async () => import('@/app/api/sections/[id]/route'),
    'sections/route': async () => import('@/app/api/sections/route'),
    'sessions/route': async () => import('@/app/api/sessions/route'),
    'sessions/self/route': async () => import('@/app/api/sessions/self/route'),
    'shares/route': async () => import('@/app/api/shares/route'),
    'sources/[id]/pushes/route': async () =>
      import('@/app/api/sources/[id]/pushes/route'),
    'sources/route': async () => import('@/app/api/sources/route'),
    'topics/route': async () => import('@/app/api/topics/route'),
    'transcriptions/route': async () =>
      import('@/app/api/transcriptions/route'),
    'users/self/classifiers/[id]/route': async () =>
      import('@/app/api/users/self/classifiers/[id]/route'),
    'users/self/classifiers/route': async () =>
      import('@/app/api/users/self/classifiers/route'),
    'users/self/notifications/[feed_id]/route': async () =>
      import('@/app/api/users/self/notifications/[feed_id]/route'),
    'users/self/notifications/rules/[id]/route': async () =>
      import('@/app/api/users/self/notifications/rules/[id]/route'),
    'users/self/notifications/rules/route': async () =>
      import('@/app/api/users/self/notifications/rules/route'),
    'users/self/player/route': async () =>
      import('@/app/api/users/self/player/route'),
    'users/self/preferences/route': async () =>
      import('@/app/api/users/self/preferences/route'),
    'users/self/push/subscriptions/[id]/route': async () =>
      import('@/app/api/users/self/push/subscriptions/[id]/route'),
    'users/self/push/subscriptions/route': async () =>
      import('@/app/api/users/self/push/subscriptions/route'),
    'users/self/reads/[article_id]/route': async () =>
      import('@/app/api/users/self/reads/[article_id]/route'),
    'users/self/reads/route': async () =>
      import('@/app/api/users/self/reads/route'),
    'users/self/rivers/[id]/route': async () =>
      import('@/app/api/users/self/rivers/[id]/route'),
    'users/self/rivers/route': async () =>
      import('@/app/api/users/self/rivers/route'),
    'users/self/saves/[article_id]/route': async () =>
      import('@/app/api/users/self/saves/[article_id]/route'),
    'users/self/saves/feeds/route': async () =>
      import('@/app/api/users/self/saves/feeds/route'),
    'users/self/saves/route': async () =>
      import('@/app/api/users/self/saves/route'),
    'users/self/saves/tags/[name]/route': async () =>
      import('@/app/api/users/self/saves/tags/[name]/route'),
    'users/self/saves/tags/route': async () =>
      import('@/app/api/users/self/saves/tags/route'),
    'users/self/searches/[id]/route': async () =>
      import('@/app/api/users/self/searches/[id]/route'),
    'users/self/searches/route': async () =>
      import('@/app/api/users/self/searches/route'),
    'users/self/shares/[article_id]/route': async () =>
      import('@/app/api/users/self/shares/[article_id]/route'),
    'users/self/tokens/[id]/route': async () =>
      import('@/app/api/users/self/tokens/[id]/route'),
    'users/self/tokens/route': async () =>
      import('@/app/api/users/self/tokens/route'),
    'users/self/usage/route': async () =>
      import('@/app/api/users/self/usage/route'),
    'users/self/webhooks/[id]/route': async () =>
      import('@/app/api/users/self/webhooks/[id]/route'),
    'users/self/webhooks/route': async () =>
      import('@/app/api/users/self/webhooks/route'),
  } satisfies Record<string, () => Promise<Record<string, unknown>>>),
);

beforeAll(async () => {
  const files = await routeFiles(API);
  const listed = files.map((file) =>
    path.relative(API, file).replace(MODULE_PATTERN, ''),
  );
  expect(
    listed
      .filter((relation2) => !ROUTES.has(relation2))
      .toSorted((a, b) => collator.compare(a, b)),
  ).toEqual([]);
  for (const relation of listed) {
    const route = `/api/${relation}`
      .replace(MODULE_PATTERN_2, '')
      .replaceAll(MODULE_PATTERN_3, '{$1}');
    const module = await ROUTES.get(relation)!();
    for (const method of METHODS) {
      const handler = module[method.toUpperCase()];
      if (typeof handler === 'function') {
        const name = `${method.toUpperCase()} ${route}`;
        handlers.set(name, answering(name, handler));
      }
    }
  }
});

/** A route module's export as a handler that must answer with a `Response`. */
const answering =
  (name: string, handler: unknown): Handler =>
  async (request, context) => {
    if (typeof handler !== 'function') {
      throw new TypeError(`${name} is not a function`);
    }
    const response: unknown = await Reflect.apply(handler, undefined, [
      request,
      context,
    ]);
    if (!(response instanceof Response)) {
      throw new TypeError(`${name} did not answer with a Response`);
    }
    return response;
  };

/** Follow a `$ref` of the document. */
function deref(node: unknown): Json {
  let current = objectOf(node);
  while (typeof current['$ref'] === 'string') {
    current = lookUp(current['$ref']);
  }
  return current;
}

/** The member of the document a local `$ref` points at. */
function lookUp(ref: string): Json {
  return ref
    .slice(2)
    .split('/')
    .reduce<Json>((at, key) => {
      const next = at[key];
      if (!isObject(next)) {
        throw new TypeError(`${ref} does not resolve`);
      }
      return next;
    }, spec);
}

/** Every `$ref` in a node. */
function references(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const n of node) {
      references(n, found);
    }
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') {
        found.push(value);
      } else {
        references(value, found);
      }
    }
  } else {
    // Scalars hold no references.
  }
  return found;
}

/** A schema with `$ref` and `allOf` resolved into one object schema. */
function flat(schema: unknown): Json {
  const s = deref(schema);
  if (!Array.isArray(s['allOf'])) {
    return s;
  }
  const merged = { ...s };
  delete merged['allOf'];
  let properties = objectOf(s['properties']);
  let required = stringsOf(s['required']);
  for (const part of s['allOf']) {
    const f = flat(part);
    properties = { ...properties, ...objectOf(f['properties']) };
    required = [...required, ...stringsOf(f['required'])];
    if (f['additionalProperties'] === false) {
      merged['additionalProperties'] = false;
    }
  }
  // eslint-disable-next-line tslop/no-known-value-widening -- the function is recursive, so its return type must be written out
  return { ...merged, type: 'object', properties, required };
}

/** The parameters of an operation, its path's included. */
function parametersOf(op: Operation & { path: string }): Parameter[] {
  const item = spec.paths[op.path]!;
  return [...listOf(item['parameters']), ...(op.parameters ?? [])].flatMap(
    (p) => {
      const found = deref(p);
      return isParameter(found) ? [found] : [];
    },
  );
}

const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/u;

/** The JSON type of a value, where a whole number is an integer. */
function jsonTypeOf(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  if (Number.isInteger(value)) {
    return 'integer';
  }
  return typeof value;
}

/** What is wrong with `value` against `schema`, as messages naming where. */
function violations(schema: unknown, value: unknown, at = '$'): string[] {
  const s = deref(schema);
  if (Array.isArray(s['allOf'])) {
    return s['allOf'].flatMap((p: unknown) => violations(p, value, at));
  }
  for (const key of ['oneOf', 'anyOf'] as const) {
    const raw = s[key];
    const options = Array.isArray(raw) ? listOf(raw) : undefined;
    if (options) {
      return options.some((o) => violations(o, value, at).length === 0)
        ? []
        : [`${at}: matches none of ${key}`];
    }
  }
  const types = typeNamesOf(s['type']);
  const actual = jsonTypeOf(value);
  if (
    types.length > 0 &&
    !types.includes(actual) &&
    !(actual === 'integer' && types.includes('number'))
  ) {
    return [`${at}: is ${actual}, not ${types.join('|')}`];
  }
  const problems: string[] = [];
  if (Array.isArray(s['enum']) && !s['enum'].includes(value)) {
    problems.push(`${at}: ${JSON.stringify(value)} is not in the enum`);
  }
  if (typeof value === 'string') {
    if (
      typeof s['pattern'] === 'string' &&
      !new RegExp(s['pattern'], 'u').test(value)
    ) {
      problems.push(`${at}: does not match ${s['pattern']}`);
    }
    if (s['format'] === 'date-time' && !DATE_TIME.test(value)) {
      problems.push(`${at}: ${value} is not an RFC 3339 time`);
    }
    if (s['format'] === 'date' && !VIOLATIONS_PATTERN.test(value)) {
      problems.push(`${at}: ${value} is not a date`);
    }
    if (s['format'] === 'uri' && !URL.canParse(value)) {
      problems.push(`${at}: ${value} is not an address`);
    }
  }
  if (typeof value === 'number') {
    if (typeof s['minimum'] === 'number' && value < s['minimum']) {
      problems.push(`${at}: below ${s['minimum']}`);
    }
    if (typeof s['maximum'] === 'number' && value > s['maximum']) {
      problems.push(`${at}: above ${s['maximum']}`);
    }
  }
  if (Array.isArray(value) && s['items']) {
    for (const [index, v] of value.entries()) {
      problems.push(...violations(s['items'], v, `${at}[${index}]`));
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const object = objectOf(value);
    const properties = objectOf(s['properties']);
    for (const key of stringsOf(s['required'])) {
      if (!(key in object)) {
        problems.push(`${at}: lacks ${key}`);
      }
    }
    for (const [key, v] of Object.entries(object)) {
      if (key in properties) {
        problems.push(...violations(properties[key], v, `${at}.${key}`));
      } else if (s['additionalProperties'] === false) {
        problems.push(`${at}: has the undocumented member ${key}`);
      } else if (typeof s['additionalProperties'] === 'object') {
        problems.push(
          ...violations(s['additionalProperties'], v, `${at}.${key}`),
        );
      } else {
        // An extra member with no schema of its own is allowed.
      }
    }
  }
  return problems;
}

describe('openapi.json', () => {
  it('is OpenAPI 3.1 and says what it leaves out', () => {
    expect(spec.openapi).toMatch(IS_OPEN_API_3_1_AND_PATTERN);
    expect(spec.info['title']).toBeTruthy();
    expect(spec.info['version']).toBeTruthy();
    expect(spec.info['description']).toContain('outside `/api`');
  });

  it('resolves every $ref', () => {
    const missing = references(spec).filter((ref) => {
      try {
        deref({ $ref: ref });
        return false;
      } catch {
        return true;
      }
    });
    expect(missing).toEqual([]);
  });

  it('holds only paths under /api, never one that is not REST', () => {
    const paths = Object.keys(spec.paths);
    expect(paths.filter((p) => !p.startsWith('/api/'))).toEqual([]);
    expect(
      paths.filter((p) => NOT_REST.some((prefix) => p.startsWith(prefix))),
    ).toEqual([]);
  });

  it('names its paths as lowercase plural nouns with no hyphens', () => {
    const odd = Object.keys(spec.paths).filter((route) =>
      route
        .split('/')
        .slice(1)
        .some((segment) => !NAMES_ITS_PATHS_AS_PATTERN.test(segment)),
    );
    expect(odd).toEqual([]);
  });

  it('has an operation for every route under /api, and a route for every operation', () => {
    const routes = [...handlers.keys()].filter(
      (key) =>
        !ALIASES.has(key) &&
        !NOT_REST.some((prefix) => key.split(' ', 2)[1]!.startsWith(prefix)),
    );
    expect(
      routes
        .filter((key) => !operations.has(key))
        .toSorted((a, b) => collator.compare(a, b)),
    ).toEqual([]);
    expect(
      [...operations.keys()]
        .filter((key) => !handlers.has(key))
        .toSorted((a, b) => collator.compare(a, b)),
    ).toEqual([]);
  });

  it('keeps the aliases out of the contract', () => {
    expect([...ALIASES].filter((key) => operations.has(key))).toEqual([]);
    expect([...ALIASES].filter((key) => !handlers.has(key))).toEqual([]);
  });

  it('describes every operation fully', () => {
    const declared = new Set(spec.tags.map((t) => t.name));
    const ids = new Set<string>();
    const lacking: string[] = [];
    for (const [key, op] of operations) {
      if (
        !DESCRIBES_EVERY_OPERATION_FULLY_PATTERN.test(op.operationId) ||
        ids.has(op.operationId)
      ) {
        lacking.push(`${key}: operationId`);
      }
      ids.add(op.operationId);
      if (!op.tags?.length || op.tags.some((t) => !declared.has(t))) {
        lacking.push(`${key}: tags`);
      }
      if (!op.summary) {
        lacking.push(`${key}: summary`);
      }
      if (!op.security && !spec.security) {
        lacking.push(`${key}: security`);
      }
      const names = new Set(
        parametersOf(op)
          .filter((p) => p.in === 'path')
          .map((p) => p.name),
      );
      const wanted = Array.from(
        op.path.matchAll(DESCRIBES_EVERY_OPERATION_FULLY_PATTERN_2),
        (m) => m[1],
      );
      if (wanted.some((n) => !names.has(n!)) || names.size !== wanted.length) {
        lacking.push(`${key}: path parameters`);
      }
      for (const p of parametersOf(op).filter((x) => x.in === 'path')) {
        if (!p.required) {
          lacking.push(`${key}: ${p.name} must be required`);
        }
      }
      if (
        ['POST', 'PUT', 'PATCH'].includes(key.split(' ', 1)[0]!) &&
        !op.responses['415'] &&
        op.requestBody
      ) {
        const types = Object.keys(objectOf(deref(op.requestBody)['content']));
        if (types.some((t) => t.includes('json')) && !op.responses['400']) {
          lacking.push(`${key}: 400`);
        }
      }
    }
    expect(lacking).toEqual([]);
  });

  it('answers every error as a problem document, and every creation with a Location', () => {
    const wrong: string[] = [];
    for (const [key, op] of operations) {
      for (const [status, raw] of Object.entries(op.responses)) {
        const response = deref(raw);
        const content = objectOf(response['content']);
        const problemSchema = objectOf(content['application/problem+json'])[
          'schema'
        ];
        if (
          Number(status) >= 400 &&
          (Object.keys(content).join(',') !== 'application/problem+json' ||
            !problemSchema)
        ) {
          wrong.push(`${key} ${status}: not application/problem+json`);
        }
        if (status === '201' && !objectOf(response['headers'])['Location']) {
          wrong.push(`${key} 201: no Location`);
        }
        if (status === '204' && Object.keys(content).length > 0) {
          wrong.push(`${key} 204: has a body`);
        }
      }
      if (
        parametersOf(op).some((p) => p.name === 'If-Match') &&
        !op.responses['412']
      ) {
        wrong.push(`${key}: If-Match without 412`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('openapi.json members and security', () => {
  it('names JSON members in snake_case and times as RFC 3339', () => {
    const wrong: string[] = [];
    const checkMembers = (
      members: Readonly<Record<string, unknown>>,
      at: string,
    ): void => {
      for (const [name, schema] of Object.entries(members)) {
        // The browser's own PushSubscription member, accepted next to expiration_time.
        if (!CHECK_MEMBERS_PATTERN.test(name) && name !== 'expirationTime') {
          wrong.push(`${at}: ${name}`);
        }
        const type = objectOf(schema)['type'];
        const isString =
          type === 'string' || (Array.isArray(type) && type.includes('string'));
        if (
          name.endsWith('_at') &&
          isString &&
          objectOf(schema)['format'] !== 'date-time'
        ) {
          wrong.push(`${at}: ${name} is not date-time`);
        }
      }
    };
    const walk = (node: unknown, at: string): void => {
      if (Array.isArray(node)) {
        for (const [index, n] of node.entries()) {
          walk(n, `${at}[${index}]`);
        }
      } else if (node && typeof node === 'object') {
        for (const [key, entry] of Object.entries(node)) {
          const value: unknown = entry;
          if (['example', 'examples', 'enum'].includes(key)) {
            continue;
          }
          if (key === 'properties' && value && typeof value === 'object') {
            checkMembers(objectOf(value), at);
          }
          walk(value, `${at}.${key}`);
        }
      } else {
        // Scalars have no members to check.
      }
    };
    walk(spec.paths, 'paths');
    walk(spec.components, 'components');
    expect(wrong).toEqual([]);
  });

  it('declares the cursor on every list that has a next page', () => {
    const wrong: string[] = [];
    for (const [key, op] of operations) {
      const media = objectOf(
        objectOf(deref(op.responses['200'] ?? {})['content'])[
          'application/json'
        ],
      );
      const properties = objectOf(flat(media['schema'])['properties']);
      if (properties['next']) {
        const names = new Set(parametersOf(op).map((p) => p.name));
        if (!names.has('cursor') || !names.has('limit')) {
          wrong.push(key);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('declares only the session cookie, which any signed-in person holds', () => {
    expect(Object.keys(spec.components['securitySchemes']!)).toEqual([
      'session',
    ]);
    expect(spec.security).toEqual([{ session: [] }]);
    expect(
      String(spec.components['securitySchemes']!['session']!['description']),
    ).toContain('curator capability');
  });

  it('leaves no component unused', () => {
    const used = new Set(references(spec));
    const unused = Object.entries(spec.components)
      .filter(([kind]) => kind !== 'securitySchemes')
      .flatMap(([kind, items]) =>
        Object.keys(items).map((name) => `#/components/${kind}/${name}`),
      )
      .filter((ref) => !used.has(ref));
    expect(unused).toEqual([]);
  });
});

/** The signed-in caller, and a second person. */
const ME = 7;

/** What a fresh world holds, as the ids the requests name. */
interface World {
  feed: string;
  source: string;
  article: string;
  section: string;
  classifier: string;
  search: string;
  token: string;
  webhook: string;
  rule: string;
  push: string;
  river: string;
  edition: string;
  conversation: string;
  briefing: string;
  recommendation: string;
  feedImport: string;
  day: string;
}

/** One request to make: its path values, query, body and expected status. */
interface Case {
  params?: Record<string, string>;
  query?: string;
  body?: unknown;
  /** A body that is not JSON: its media type and text. */
  raw?: { type: string; text: string };
  headers?: Record<string, string>;
  /** What must have happened before: operations and the cases they are called with. */
  setup?: [string, Case][];
  status: number;
}

/** The day the followed feed has stories for, and a day before it with a stored paper. */
const DAY = '2026-10-20';
const EARLIER = '2026-10-19';

/** The feed an address leads to, for any address. */
const FEED_XML =
  '<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title><link>https://a.example.org/</link><item><title>One</title><link>https://a.example.org/1</link><guid>1</guid></item></channel></rss>';

const OPML =
  '<?xml version="1.0"?><opml version="2.0"><head/><body><outline text="A" type="rss" xmlUrl="https://o.example.org/feed"/></body></opml>';

const READ = 'POST /api/users/self/reads/{article_id}';
const SAVE = 'POST /api/users/self/saves/{article_id}';
const SHARE = 'POST /api/users/self/shares/{article_id}';
const NOTIFY = 'PUT /api/users/self/notifications/{feed_id}';

const PLAYER = (w: World): Case => ({
  body: {
    rate: 1,
    current: { article_id: w.article, position: 12 },
    queue: [],
    history: [],
  },
  status: 200,
});
const SAVED = (w: World): Case => ({
  params: { article_id: w.article },
  body: { tags: ['later'] },
  status: 201,
});
const SHARED = (w: World): Case => ({
  params: { article_id: w.article },
  body: { comments: 'Worth a read.' },
  status: 201,
});
const NOTIFIED = (w: World): Case => ({
  params: { feed_id: w.feed },
  body: { channels: ['web'] },
  status: 201,
});

/** The requests that succeed, by operation. */
const VALID = new Map<string, (w: World) => Case>(
  Object.entries({
    'GET /api/articles': () => ({ query: 'q=rust', status: 200 }),
    'GET /api/articles/{id}': (w) => ({
      params: { id: w.article },
      status: 200,
    }),
    'GET /api/articles/{id}/similar': (w) => ({
      params: { id: w.article },
      status: 200,
    }),
    'POST /api/articles/{id}/extractions': (w) => ({
      params: { id: w.article },
      status: 200,
    }),
    'POST /api/editions': () => ({ body: { name: 'Second' }, status: 201 }),
    'PATCH /api/editions/{id}': (w) => ({
      params: { id: w.edition },
      body: { name: 'Renamed' },
      status: 200,
    }),
    'DELETE /api/editions/{id}': (w) => ({
      params: { id: w.edition },
      status: 204,
    }),
    'GET /api/editions/{id}/issues/{date}': (w) => ({
      params: { id: w.edition, date: w.day },
      status: 200,
    }),
    'GET /api/editions/self/briefings': () => ({ status: 200 }),
    'POST /api/editions/self/briefings': () => ({ status: 404 }),
    'GET /api/editions/self/briefings/{id}': (w) => ({
      params: { id: w.briefing },
      status: 200,
    }),
    'GET /api/editions/self/issues': () => ({ status: 200 }),
    'POST /api/editions/self/issues': () => ({
      body: { date: DAY },
      status: 201,
    }),
    'GET /api/editions/self/issues/{date}': (w) => ({
      params: { date: w.day },
      status: 200,
    }),
    'POST /api/articles/{id}/answers': (w) => ({
      params: { id: w.article },
      body: { question: 'What is it about?' },
      status: 200,
    }),
    'GET /api/conversations': () => ({ status: 200 }),
    'POST /api/conversations': () => ({ status: 201 }),
    'GET /api/conversations/suggestions': () => ({ status: 200 }),
    'GET /api/conversations/{id}': (w) => ({
      params: { id: w.conversation },
      status: 200,
    }),
    'DELETE /api/conversations/{id}': (w) => ({
      params: { id: w.conversation },
      status: 204,
    }),
    'POST /api/conversations/{id}/messages': (w) => ({
      params: { id: w.conversation },
      body: { content: 'What happened today?' },
      status: 201,
    }),
    'POST /api/articles/{id}/emails': (w) => ({
      params: { id: w.article },
      body: { to: 'friend@example.org' },
      status: 202,
    }),
    'GET /api/feeds': () => ({ status: 200 }),
    'POST /api/feeds': () => ({
      body: { url: 'https://new.example.org/feed.xml' },
      status: 201,
    }),
    'PATCH /api/feeds/{id}': (w) => ({
      params: { id: w.feed },
      body: { title: 'Mine' },
      status: 200,
    }),
    'DELETE /api/feeds/{id}': (w) => ({ params: { id: w.feed }, status: 204 }),
    'POST /api/feeds/imports': () => ({
      raw: { type: 'text/x-opml', text: OPML },
      status: 201,
    }),
    'GET /api/feeds/imports/{id}': (w) => ({
      params: { id: w.feedImport },
      status: 200,
    }),
    'POST /api/feeds/{id}/refreshes': (w) => ({
      params: { id: w.feed },
      status: 200,
    }),
    'GET /api/feeds/{id}/statistics': (w) => ({
      params: { id: w.feed },
      status: 200,
    }),
    'GET /api/feeds/{id}/similar': (w) => ({
      params: { id: w.feed },
      status: 200,
    }),
    'GET /api/feeds/trending': () => ({ status: 200 }),
    'POST /api/feeds/conversions': () => ({
      body: { url: 'https://example.substack.com' },
      status: 200,
    }),
    'GET /api/feeds/recommendations': () => ({ status: 200 }),
    'POST /api/feeds/recommendations': () => ({
      body: {
        url: 'https://fresh.example.org/feed',
        description: 'Worth reading.',
      },
      status: 201,
    }),
    'PATCH /api/feeds/recommendations/{id}': (w) => ({
      params: { id: w.recommendation },
      body: { status: 'declined' },
      headers: { 'Content-Type': 'application/merge-patch+json' },
      status: 200,
    }),
    'GET /api/podcasts': () => ({ query: 'q=rust', status: 200 }),
    'GET /api/news/topics': () => ({ status: 200 }),
    'POST /api/transcriptions': () => ({
      raw: { type: 'audio/webm', text: 'not really audio' },
      status: 200,
    }),
    'GET /api/feeds/suggestions': () => ({ status: 200 }),
    'POST /api/feeds/refreshes': () => ({ status: 200 }),
    'POST /api/feeds/moves': (w) => ({
      body: { feed_ids: [w.feed], section_id: w.section },
      status: 200,
    }),
    'POST /api/feeds/removals': (w) => ({
      body: { feed_ids: [w.feed] },
      status: 200,
    }),
    'GET /api/push/configuration': () => ({ status: 200 }),
    'GET /api/sources': () => ({ query: 'order=reads', status: 200 }),
    'POST /api/sections': () => ({ body: { name: 'World' }, status: 201 }),
    'PATCH /api/sections/{id}': (w) => ({
      params: { id: w.section },
      body: { name: 'Tech news' },
      status: 200,
    }),
    'DELETE /api/sections/{id}': (w) => ({
      params: { id: w.section },
      status: 204,
    }),
    'GET /api/topics': () => ({ status: 200 }),
    'DELETE /api/sessions': () => ({ status: 204 }),
    'DELETE /api/sessions/self': () => ({ status: 204 }),
    'GET /api/users/self/classifiers': () => ({ status: 200 }),
    'POST /api/users/self/classifiers': () => ({
      body: { kind: 'title', value: 'zig', score: 'like' },
      status: 201,
    }),
    'DELETE /api/users/self/classifiers/{id}': (w) => ({
      params: { id: w.classifier },
      status: 204,
    }),
    'GET /api/users/self/searches': () => ({ status: 200 }),
    'POST /api/users/self/searches': () => ({
      body: { query: 'zig' },
      status: 201,
    }),
    'DELETE /api/users/self/searches/{id}': (w) => ({
      params: { id: w.search },
      status: 204,
    }),
    'GET /api/users/self/player': () => ({ status: 200 }),
    'PUT /api/users/self/player': (w) => PLAYER(w),
    'DELETE /api/users/self/player': (w) => ({
      setup: [['PUT /api/users/self/player', PLAYER(w)]],
      status: 204,
    }),
    'POST /api/users/self/reads': (w) => ({
      body: { article_ids: [w.article] },
      status: 200,
    }),
    'GET /api/users/self/preferences': () => ({ status: 200 }),
    'PATCH /api/users/self/preferences': () => ({
      body: { mark_read_on_scroll: true },
      status: 200,
    }),
    'POST /api/users/self/reads/{article_id}': (w) => ({
      params: { article_id: w.article },
      status: 201,
    }),
    'PATCH /api/users/self/reads/{article_id}': (w) => ({
      setup: [[READ, { params: { article_id: w.article }, status: 201 }]],
      params: { article_id: w.article },
      body: { seconds: 30 },
      status: 200,
    }),
    'DELETE /api/users/self/reads/{article_id}': (w) => ({
      setup: [[READ, { params: { article_id: w.article }, status: 201 }]],
      params: { article_id: w.article },
      status: 204,
    }),
    'GET /api/users/self/rivers': () => ({ status: 200 }),
    'POST /api/users/self/rivers': () => ({
      body: { river_id: 'saves', side: 'left', position: 1 },
      status: 201,
    }),
    'PUT /api/users/self/rivers': () => ({
      body: { items: [{ river_id: 'all', side: 'right', position: 0 }] },
      status: 200,
    }),
    'DELETE /api/users/self/rivers/{id}': (w) => ({
      params: { id: w.river },
      status: 204,
    }),
    'GET /api/users/self/saves': () => ({ status: 200 }),
    'GET /api/users/self/saves/tags': () => ({ status: 200 }),
    'PATCH /api/users/self/saves/tags/{name}': (w) => ({
      setup: [[SAVE, SAVED(w)]],
      params: { name: 'later' },
      body: { name: 'sooner' },
      status: 200,
    }),
    'DELETE /api/users/self/saves/tags/{name}': (w) => ({
      setup: [[SAVE, SAVED(w)]],
      params: { name: 'later' },
      status: 204,
    }),
    'GET /api/users/self/saves/feeds': () => ({ status: 200 }),
    'POST /api/users/self/saves/{article_id}': (w) => SAVED(w),
    'DELETE /api/users/self/saves/{article_id}': (w) => ({
      setup: [[SAVE, SAVED(w)]],
      params: { article_id: w.article },
      status: 204,
    }),
    'POST /api/users/self/shares/{article_id}': (w) => SHARED(w),
    'DELETE /api/users/self/shares/{article_id}': (w) => ({
      setup: [[SHARE, SHARED(w)]],
      params: { article_id: w.article },
      status: 204,
    }),
    'GET /api/shares': () => ({ status: 200 }),
    'POST /api/users/self/notifications/rules': () => ({
      body: { kind: 'title', value: 'zig', channels: ['web'] },
      status: 201,
    }),
    'DELETE /api/users/self/notifications/rules/{id}': (w) => ({
      params: { id: w.rule },
      status: 204,
    }),
    'PUT /api/users/self/notifications/{feed_id}': (w) => NOTIFIED(w),
    'DELETE /api/users/self/notifications/{feed_id}': (w) => ({
      setup: [[NOTIFY, NOTIFIED(w)]],
      params: { feed_id: w.feed },
      status: 204,
    }),
    'POST /api/users/self/push/subscriptions': () => ({
      body: {
        endpoint: 'https://push.example.org/other',
        keys: { p256dh: 'B'.repeat(87), auth: 'B'.repeat(22) },
      },
      status: 201,
    }),
    'DELETE /api/users/self/push/subscriptions/{id}': (w) => ({
      params: { id: w.push },
      status: 204,
    }),
    'GET /api/users/self/usage': () => ({ status: 200 }),
    'POST /api/users/self/tokens': () => ({
      body: { scope: 'saves' },
      status: 201,
    }),
    'DELETE /api/users/self/tokens/{id}': (w) => ({
      params: { id: w.token },
      status: 204,
    }),
    'POST /api/users/self/webhooks': () => ({
      body: { url: 'https://hooks.example.org/new', events: ['like'] },
      status: 201,
    }),
    'DELETE /api/users/self/webhooks/{id}': (w) => ({
      params: { id: w.webhook },
      status: 204,
    }),
  } satisfies Record<string, (w: World) => Case>),
);

let restore: (() => void) | null = null;
let cookie: string;

/** Call the route of an operation as the caller (or nobody). */
async function call(
  key: string,
  c: Case,
  options: { cookie?: string | null; headers?: Record<string, string> } = {},
): Promise<Response> {
  const [method = '', route = ''] = key.split(' ');
  const params = c.params ?? {};
  const pathname = route.replaceAll(
    DESCRIBES_EVERY_OPERATION_FULLY_PATTERN_2,
    (_, name: string) => encodeURIComponent(params[name] ?? 'x'),
  );
  const query = c.query ? `?${c.query}` : '';
  const url = `https://app.test${pathname}${query}`;
  const headers: Record<string, string> = {};
  const who = options.cookie === undefined ? cookie : options.cookie;
  jar.clear();
  if (who) {
    headers['cookie'] = `${SESSION_COOKIE}=${who}`;
    jar.set(SESSION_COOKIE, who);
  }
  let body: string | undefined;
  if (c.raw) {
    headers['Content-Type'] = c.raw.type;
    body = c.raw.text;
  } else if (c.body === undefined) {
    // Without a raw or JSON body, the request sends no body.
  } else {
    headers['Content-Type'] = 'application/json';
    body = typeof c.body === 'string' ? c.body : JSON.stringify(c.body);
  }
  Object.assign(headers, c.headers, options.headers);
  const handler = handlers.get(key);
  if (!handler) {
    throw new Error(`no route for ${key}`);
  }
  return handler(new Request(url, { method, headers, body }), {
    params: Promise.resolve(params),
  });
}

/** Make a thing through its route and read what it answered. */
async function make(key: string, body?: unknown): Promise<Json> {
  const res = await call(key, { body, status: 0 });
  if (res.status >= 300) {
    throw new Error(`${key} answered ${res.status}: ${await res.text()}`);
  }
  return res.json<Json>();
}

/** A fresh database with one person who has something of everything. */
async function world(): Promise<World> {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, {
    SESSION_SECRET,
    AI: {
      run: jest.fn(async () => ({
        response: 'An answer.',
        text: 'a spoken question',
      })),
    },
    EMAIL: { send: jest.fn(async () => ({})) },
    EMAIL_FROM: 'news@example.org',
    VAPID_PUBLIC_KEY: 'BPublicKey',
    CURATOR_EMAILS: 'a@example.org',
  });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@example.org', 'g8', 'b@example.org');
  cookie = await tokenFor({ id: ME });
  const repo = dataServices(createDatabase(made.d1));
  const feed = (await repo.models.feeds.addFeed(
    ME,
    'https://a.example.org/feed',
  ))!;
  await repo.models.reading.writeEdition(feed.source_id, DAY, [
    {
      url: 'https://a.example.org/1',
      title: 'Rust ships',
      source: 'a',
      favicon: '',
      summary: 'Rust ships a release.',
      image: '',
      published_at: '',
      points: 0,
      body_text: 'All about rust and its release.',
    },
  ]);
  const articles = await repo.articles.sourceArticles(feed.source_id, DAY);
  const article = articles[0]!;
  const briefing = await repo.notes.saveBriefing({
    user_id: ME,
    slot: 'morning',
    local_date: DAY,
    frequency: 'daily',
    period_start: '2026-10-19T08:30:00.000Z',
    title: 'Morning',
    summary: 'Note.',
    stories: '[]',
    sections: '[]',
    status: 'complete',
    error: null,
    model: null,
    tokens: null,
    seconds: null,
  });
  await repo.issues.saveIssue(
    ME,
    EARLIER,
    JSON.stringify({ groups: [{ name: null, desks: [] }] }),
    'Note.',
  );
  const conversation = await repo.assistant.addConversation(ME);
  const id = (thing: Json) => String(thing['id']);
  const section = await make('POST /api/sections', { name: 'Tech' });
  const classifier = await make('POST /api/users/self/classifiers', {
    kind: 'title',
    value: 'rust',
    score: 'like',
  });
  const search = await make('POST /api/users/self/searches', { query: 'rust' });
  const token = await make('POST /api/users/self/tokens', { scope: 'saves' });
  const webhook = await make('POST /api/users/self/webhooks', {
    url: 'https://hooks.example.org/x',
    events: ['save'],
  });
  const rule = await make('POST /api/users/self/notifications/rules', {
    kind: 'title',
    value: 'rust',
    channels: ['web'],
  });
  const push = await make('POST /api/users/self/push/subscriptions', {
    endpoint: 'https://push.example.org/abc',
    keys: { p256dh: 'A'.repeat(87), auth: 'A'.repeat(22) },
  });
  const river = await make('POST /api/users/self/rivers', {
    river_id: 'all',
    side: 'left',
    position: 0,
  });
  const edition = await make('POST /api/editions', { name: 'Mine' });
  const recommendation = await make('POST /api/feeds/recommendations', {
    url: 'https://r.example.org/feed',
    description: 'Good.',
  });
  await repo.editions.saveEditionIssue(
    Number(edition['id']),
    EARLIER,
    JSON.stringify({ groups: [{ name: null, desks: [] }] }),
    null,
  );
  const importDb = createDatabase(made.d1);
  const feedImport = await new ImportsService(new ImportsRepository(importDb), {
    importer: new ImportFeeds(
      new SubscriptionsService(new SubscriptionsRepository(importDb)),
      new FeedsReadModel(importDb),
      new HeadingsService(new HeadingsRepository(importDb)),
    ),
  }).start(ME, 3);
  return {
    feed: String(feed.id),
    source: String(feed.source_id),
    article: String(article.id),
    section: id(section),
    classifier: id(classifier),
    search: id(search),
    token: id(token),
    webhook: id(webhook),
    rule: id(rule),
    push: id(push),
    river: id(river),
    edition: id(edition),
    conversation: String(conversation.id),
    briefing: String(briefing.id),
    recommendation: id(recommendation),
    feedImport: feedImport.id,
    day: EARLIER,
  };
}

beforeEach(() => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    return url.includes('itunes.apple.com')
      ? Response.json({
          resultCount: 1,
          results: [
            {
              collectionName: 'Podcast',
              artistName: 'Someone',
              feedUrl: 'https://p.example.org/feed',
              artworkUrl100: 'https://p.example.org/a.jpg',
            },
          ],
        })
      : new Response(FEED_XML, {
          headers: { 'Content-Type': 'application/rss+xml' },
        });
  });
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  restore?.();
  restore = null;
  jest.restoreAllMocks();
});

/** A value of the wrong type for a member, or one outside its enum. */
// eslint-disable-next-line sonarjs/function-return-type -- the point is to produce a value of the wrong type, so the types differ by design
function wrongValue(schema: unknown): string | number | undefined {
  const s = deref(schema);
  if (Array.isArray(s['enum'])) {
    return '__not_a_member__';
  }
  const type = typeNamesOf(s['type']).find((t) => t !== 'null');
  if (type === 'string') {
    return 12_345;
  }
  return type ? 'text' : undefined;
}

/** Text that is no id, date, number or choice, for a path or query. */
const JUNK_TEXT = [
  '',
  '-1',
  '0',
  '1.5',
  '99999999999999999999',
  '%00',
  '..',
  '😀',
  '2026-13-45',
  'x'.repeat(3000),
];

/** Values of every kind, for a member of a body. */
const JUNK_JSON: unknown[] = [
  null,
  '',
  [],
  {},
  -1,
  0,
  1.5,
  1e21,
  true,
  'x'.repeat(5000),
  '\u0000',
  '😀',
  { a: 1 },
  [1],
  [null],
];

/** The statuses an operation documents. */
const documented = (op: Operation): Set<number> =>
  new Set(Object.keys(op.responses).map(Number));

/** The media type of a response, without parameters. */
const mediaType = (res: Response): string =>
  (res.headers.get('content-type') ?? '').split(';', 1)[0]!.trim();

/**
 * What is wrong with an answer: a status the operation does not document, an
 * error that is not a problem document, or a body that does not fit its schema.
 */
async function wrongAnswer(op: Operation, res: Response): Promise<string[]> {
  const wrong: string[] = [];
  const status = String(res.status);
  const response = op.responses[status];
  if (!response) {
    return [`${res.status} is not documented`];
  }
  const content = objectOf(deref(response)['content']);
  const type = mediaType(res);
  if (res.status >= 400 && type !== 'application/problem+json') {
    wrong.push(`${res.status} is ${type || 'empty'}, not a problem`);
  }
  const found = content[type];
  const entry = isObject(found) ? found : undefined;
  if (res.status !== 204 && type && !entry) {
    wrong.push(`${res.status} ${type} is not documented`);
  }
  if (entry?.['schema'] && type.endsWith('json')) {
    const body = await res.clone().json<unknown>();
    wrong.push(
      ...violations(entry['schema'], body).map((v) => `${res.status} ${v}`),
    );
  }
  const headers = objectOf(deref(response)['headers']);
  if (headers['Location'] && !res.headers.get('location')) {
    wrong.push(`${res.status} lacks Location`);
  }
  return wrong;
}

describe('the controllers agree with openapi.json', () => {
  it('keeps the curator capability to the people the operator named', async () => {
    await world();
    const other = await tokenFor({ id: 8 });
    const refusals = [
      await call(
        'PATCH /api/feeds/recommendations/{id}',
        {
          params: { id: '1' },
          body: { status: 'declined' },
          headers: { 'Content-Type': 'application/merge-patch+json' },
          status: 403,
        },
        { cookie: other },
      ),
      await call(
        'GET /api/feeds/recommendations',
        { query: 'status=pending', status: 403 },
        { cookie: other },
      ),
    ];
    expect(refusals.map((r) => r.status)).toEqual([403, 403]);
    expect(refusals.map((r) => mediaType(r))).toEqual([
      'application/problem+json',
      'application/problem+json',
    ]);
  });

  it('has a valid request for every operation', () => {
    expect(
      [...operations.keys()]
        .filter((key) => !VALID.has(key))
        .toSorted((a, b) => collator.compare(a, b)),
    ).toEqual([]);
    expect([...VALID.keys()].filter((key) => !operations.has(key))).toEqual([]);
  });
});

describe('every operation agrees with openapi.json', () => {
  it.each([...operations.keys()])('%s', async (key) => {
    const op = operations.get(key)!;
    const w = await world();
    const valid = VALID.get(key)!(w);
    for (const [before, c] of valid.setup ?? []) {
      const done = await call(before, c);
      expect(done.status).toBe(c.status);
    }
    const wrong: string[] = [];
    const fail = (what: string, problems: string[]) => {
      for (const p of problems) {
        wrong.push(`${what}: ${p}`);
      }
    };
    const isPublic = Array.isArray(op.security) && op.security.length === 0;
    const writes = key.split(' ', 1)[0] !== 'GET';

    // Who may call it: the spec and the controller must say the same.
    const anonymous = await call(key, valid, { cookie: null });
    if (isPublic) {
      if (anonymous.status === 401) {
        wrong.push('declared public but answers 401 without a session');
      }
    } else {
      if (anonymous.status !== 401) {
        wrong.push(
          `declared secured but answers ${anonymous.status} without a session`,
        );
      }
      fail('no session', await wrongAnswer(op, anonymous));
    }
    if (writes && !isPublic) {
      const crossSite = await call(key, valid, {
        headers: { 'Sec-Fetch-Site': 'cross-site' },
      });
      if (crossSite.status !== 403) {
        wrong.push(`a cross-site write answers ${crossSite.status}, not 403`);
      }
      fail('cross-site', await wrongAnswer(op, crossSite));
    }

    // Input it must refuse, each time with a documented 4xx problem.
    const refused = async (what: string, c: Case, want?: number) => {
      const res = await call(key, c);
      if (res.status >= 500 || res.status < 400) {
        wrong.push(`${what}: answers ${res.status}`);
      } else if (want && res.status !== want) {
        wrong.push(`${what}: answers ${res.status}, not ${want}`);
      } else {
        // The answer is one the case allows.
      }
      fail(what, await wrongAnswer(op, res));
    };
    const parameters = parametersOf(op);
    for (const p of parameters.filter((x) => x.in === 'path')) {
      const pattern = deref(p.schema)['pattern'];
      const format = deref(p.schema)['format'];
      if (pattern || format) {
        await refused(
          `${p.name} that is not one`,
          {
            ...valid,
            params: { ...valid.params, [p.name]: 'not-valid' },
          },
          404,
        );
      }
    }
    for (const p of parameters.filter((x) => x.in === 'query')) {
      const bad = wrongValue(p.schema);
      // Everything in a query is text, so only a number, a flag or a choice can be wrong.
      if (typeof bad === 'string') {
        const query = new URLSearchParams(valid.query ?? '');
        query.set(p.name, bad);
        await refused(
          `bad ${p.name}`,
          { ...valid, query: query.toString() },
          400,
        );
      }
    }
    const content = op.requestBody
      ? objectOf(deref(op.requestBody)['content'])
      : {};
    const json = Object.entries(content).find(([type]) =>
      type.includes('json'),
    );
    if (json) {
      const schema = flat(objectOf(json[1])['schema']);
      const properties = objectOf(schema['properties']);
      const asJson = (body: string, type = 'application/json') => ({
        ...valid,
        body,
        headers: { 'Content-Type': type },
      });
      await refused('a body that is not JSON', asJson('{'), 400);
      await refused('a body that is text', asJson('hello', 'text/plain'), 415);
      await refused('a body that is an array', asJson('[]'), 400);
      await refused('a body that is null', asJson('null'), 400);
      for (const required of valid.body ? stringsOf(schema['required']) : []) {
        const rest = Object.fromEntries(
          Object.entries(objectOf(valid.body)).filter(
            ([name]) => name !== required,
          ),
        );
        await refused(`no ${required}`, { ...valid, body: rest }, 400);
      }
      for (const [name, member] of Object.entries(properties)) {
        const bad = wrongValue(member);
        if (bad !== undefined && valid.body && name in objectOf(valid.body)) {
          await refused(
            `${name} of the wrong type`,
            { ...valid, body: { ...objectOf(valid.body), [name]: bad } },
            400,
          );
        }
      }
    }
    for (const [type] of Object.entries(content).filter(
      ([t]) => !t.includes('json'),
    )) {
      await refused(
        `an empty ${type} body`,
        { ...valid, raw: { type, text: '' } },
        400,
      );
    }

    // What it does with valid input, and whether the answer fits the spec.
    const res = await call(key, valid);
    if (res.status !== valid.status) {
      wrong.push(
        `valid request answers ${res.status}, not ${valid.status}: ${await res.clone().text()}`,
      );
    }
    fail('valid', await wrongAnswer(op, res));

    // An unknown member is refused exactly when the spec says it is.
    if (json && valid.body && typeof valid.body === 'object') {
      const strict =
        flat(objectOf(json[1])['schema'])['additionalProperties'] === false;
      const extra = await call(key, {
        ...valid,
        body: { ...objectOf(valid.body), not_a_member: 1 },
      });
      if ((extra.status === 400) !== strict) {
        wrong.push(
          `the spec ${strict ? 'forbids' : 'allows'} unknown members but the controller answers ${extra.status}`,
        );
      }
    }

    // Nothing a client sends may make it answer 500.
    const survives = async (what: string, c: Case) => {
      const reply = await call(key, c);
      if (reply.status >= 500 && !documented(op).has(reply.status)) {
        wrong.push(`${what}: answers ${reply.status}`);
      } else if (reply.status >= 500) {
        wrong.push(`${what}: answers ${reply.status} to input it could refuse`);
      } else {
        fail(what, await wrongAnswer(op, reply));
      }
    };
    for (const p of parameters.filter((x) => x.in === 'path')) {
      for (const junk of JUNK_TEXT) {
        await survives(`${p.name} ${JSON.stringify(junk).slice(0, 20)}`, {
          ...valid,
          params: { ...valid.params, [p.name]: junk },
        });
      }
    }
    for (const p of parameters.filter((x) => x.in === 'query')) {
      for (const junk of JUNK_TEXT) {
        const query = new URLSearchParams(valid.query ?? '');
        query.set(p.name, junk);
        await survives(`${p.name} ${JSON.stringify(junk).slice(0, 20)}`, {
          ...valid,
          query: query.toString(),
        });
      }
    }
    if (json && valid.body && typeof valid.body === 'object') {
      const names = new Set(Object.keys(valid.body));
      const declared = objectOf(
        flat(objectOf(json[1])['schema'])['properties'],
      );
      for (const name of Object.keys(declared)) {
        names.add(name);
      }
      for (const name of names) {
        for (const junk of JUNK_JSON) {
          const shown = JSON.stringify(junk).slice(0, 20);
          await survives(`${name} ${shown}`, {
            ...valid,
            body: { ...objectOf(valid.body), [name]: junk },
          });
        }
      }
      for (const junk of [1, 'text', true]) {
        await survives(`a body that is ${JSON.stringify(junk)}`, {
          ...valid,
          body: junk,
        });
      }
    }
    expect(wrong).toEqual([]);
  });
});

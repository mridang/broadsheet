import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { HealthEndpoint } from '@/lib/web/health';
import { WorkerServer } from '@/domain/http/worker-server';
import { double } from '../../helpers/double';
import { fixtureContext } from '../fixtures';

/** A stand-in for the generated OpenNext handler, which answers every page the shell does not. */
const app = {
  fetch: async () =>
    new Response('<html>page</html>', {
      headers: { 'content-type': 'text/html' },
    }),
};

const serve = async (path: string) =>
  new WorkerServer({ app }).handle(
    new Request(`https://broadsheet.test${path}`),
    {},
    fixtureContext(),
  );

describe('the Worker in front of the app', () => {
  it('answers the health check itself with ok', async () => {
    const health = await serve('/health');
    expect(health.status).toBe(200);
  });

  it('answers robots.txt with the crawl rules of the brand', async () => {
    const robots = await serve('/robots.txt');
    expect(await robots.text()).toContain('Sitemap: https://');
  });

  it('gives an app page the security headers before sending it on', async () => {
    const page = await serve('/');
    expect(page.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('answers the health check with the check it was given', async () => {
    const health = await new WorkerServer({
      app,
      health: new HealthEndpoint({
        database: () => true,
        check: async () => ({ ok: false, details: {} }),
      }),
    }).handle(
      new Request('https://broadsheet.test/health'),
      {},
      fixtureContext(),
    );
    expect(health.status).toBe(503);
  });

  describe('with the Workers cache', () => {
    const before = Object.getOwnPropertyDescriptor(globalThis, 'caches');

    beforeAll(() => {
      const stored = new Map<string, Response>();
      Object.defineProperty(globalThis, 'caches', {
        configurable: true,
        value: {
          default: double<Cache>({
            match: async (request: RequestInfo | URL) =>
              stored.get(new Request(request).url)?.clone(),
            put: async (request: RequestInfo | URL, response: Response) => {
              stored.set(new Request(request).url, response);
            },
          }),
        },
      });
    });

    afterAll(() => {
      if (before) {
        Object.defineProperty(globalThis, 'caches', before);
      } else {
        Reflect.deleteProperty(globalThis, 'caches');
      }
    });

    it('answers the second visit to the front page from the edge cache', async () => {
      const pending: Promise<unknown>[] = [];
      const ctx = double<ExecutionContext>({
        waitUntil: (work: Promise<unknown>) => {
          pending.push(work);
        },
      });
      const visit = async () =>
        new WorkerServer({ app }).handle(
          new Request('https://broadsheet.test/'),
          {},
          ctx,
        );

      await visit();
      await Promise.all(pending);
      const second = await visit();

      expect(second.headers.get('server-timing')).toContain('edge;desc="hit"');
    });
  });
});

import { describe, expect, it } from '@jest/globals';

import { WorkerServer } from '@/domain/http/worker-server';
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
});

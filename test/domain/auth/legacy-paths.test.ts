import { describe, expect, it } from '@jest/globals';

import { forwardTo, preflight } from '@/domain/auth/legacy-paths';

describe('forwardTo', () => {
  it('sends the request to the same path under /api/auth', async () => {
    const seen: string[] = [];
    await forwardTo(
      async (request) => {
        seen.push(new URL(request.url).pathname);
        return new Response(null);
      },
      new Request('https://app.test/oauth/token?x=1', { method: 'POST' }),
      '/oauth2/token',
    );
    expect(seen).toEqual(['/api/auth/oauth2/token']);
  });

  it('keeps the query string', async () => {
    const seen: string[] = [];
    await forwardTo(
      async (request) => {
        seen.push(new URL(request.url).search);
        return new Response(null);
      },
      new Request('https://app.test/oauth/authorize?client_id=abc'),
      '/oauth2/authorize',
    );
    expect(seen).toEqual(['?client_id=abc']);
  });

  it('keeps the method and the body', async () => {
    const seen: string[] = [];
    await forwardTo(
      async (request) => {
        seen.push(`${request.method} ${await request.text()}`);
        return new Response(null);
      },
      new Request('https://app.test/oauth/token', {
        method: 'POST',
        body: 'grant_type=refresh_token',
      }),
      '/oauth2/token',
    );
    expect(seen).toEqual(['POST grant_type=refresh_token']);
  });
});

describe('preflight', () => {
  it('answers 204 with the CORS headers browser-based assistants need', () => {
    const response = preflight();
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-methods')).toBe(
      'POST, OPTIONS',
    );
  });
});

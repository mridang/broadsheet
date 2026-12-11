import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { DELETE, GET, OPTIONS, POST } from '@/app/mcp/route';
import { installEnv } from '../../domain/auth/auth-test-kit';

let restore: () => void;

beforeEach(() => {
  restore = installEnv();
});

afterEach(() => restore());

describe('/mcp', () => {
  it('challenges a caller with no token', async () => {
    const response = await POST(
      new Request('https://app.test/mcp', { method: 'POST', body: '{}' }),
    );
    expect(response.status).toBe(401);
  });

  it('refuses a token that is not ours', async () => {
    const response = await POST(
      new Request('https://app.test/mcp', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer junk',
          'content-type': 'application/json',
        },
        body: '{}',
      }),
    );
    expect(response.headers.get('www-authenticate')).toContain(
      'error="invalid_token"',
    );
  });

  it('challenges a GET with no token before refusing the method', async () => {
    const response = await GET(new Request('https://app.test/mcp'));
    expect(response.status).toBe(401);
  });

  it('challenges a DELETE with no token before refusing the method', async () => {
    const response = await DELETE(
      new Request('https://app.test/mcp', { method: 'DELETE' }),
    );
    expect(response.status).toBe(401);
  });

  it('answers the preflight', async () => {
    const response = await OPTIONS(
      new Request('https://app.test/mcp', { method: 'OPTIONS' }),
    );
    expect(response.status).toBe(204);
  });
});

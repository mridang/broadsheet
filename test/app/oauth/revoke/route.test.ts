import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { OPTIONS, POST } from '@/app/oauth/revoke/route';
import { installEnv } from '../../../domain/auth/auth-test-kit';

let restore: () => void;

beforeEach(() => {
  restore = installEnv();
});

afterEach(() => restore());

describe('/oauth/revoke', () => {
  it('is answered by Better Auth, not refused as unknown', async () => {
    const response = await POST(
      new Request('https://app.test/oauth/revoke', { method: 'POST' }),
    );
    expect(response.status).not.toBe(404);
  });

  it('lets a browser-based assistant read the answer across origins', async () => {
    const response = await POST(
      new Request('https://app.test/oauth/revoke', {
        method: 'POST',
        headers: { Origin: 'https://client.example' },
      }),
    );
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('answers the CORS preflight', async () => {
    const response = OPTIONS();
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });
});

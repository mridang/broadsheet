import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/.well-known/oauth-authorization-server/route';
import { installEnv } from '../../../domain/auth/auth-test-kit';

let restore: () => void;

beforeEach(() => {
  restore = installEnv();
});

afterEach(() => restore());

describe('/.well-known/oauth-authorization-server', () => {
  it('serves the authorization server metadata', async () => {
    const response = await GET(
      new Request('https://app.test/.well-known/oauth-authorization-server'),
    );
    expect(response.status).toBe(200);
  });
});

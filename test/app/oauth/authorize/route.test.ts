import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/oauth/authorize/route';
import { installEnv } from '../../../domain/auth/auth-test-kit';

let restore: () => void;

beforeEach(() => {
  restore = installEnv();
});

afterEach(() => restore());

describe('/oauth/authorize', () => {
  it('is answered by Better Auth, not refused as unknown', async () => {
    const response = await GET(
      new Request('https://app.test/oauth/authorize', { method: 'GET' }),
    );
    expect(response.status).not.toBe(404);
  });
});

import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { POST } from '@/app/oauth/revoke/route';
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
});

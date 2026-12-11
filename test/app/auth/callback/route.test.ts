import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/auth/callback/route';
import { installEnv } from '../../../domain/auth/auth-test-kit';

let restore: () => void;

beforeEach(() => {
  restore = installEnv();
});

afterEach(() => restore());

describe('/auth/callback', () => {
  it('hands the Google callback to Better Auth', async () => {
    const response = await GET(
      new Request('https://app.test/auth/callback?code=x&state=y'),
    );
    expect(response.status).not.toBe(404);
  });
});

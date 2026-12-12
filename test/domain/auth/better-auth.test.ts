import { describe, expect, it } from '@jest/globals';

import { googleProvider } from '@/domain/auth/better-auth';
import { SITE_URL } from '@/domain/modules/brand';

describe('googleProvider', () => {
  it('sends the callback to the path registered with Google', () => {
    expect(
      googleProvider({ clientId: 'id', clientSecret: 'secret' }).redirectURI,
    ).toBe(`${SITE_URL}/auth/callback`);
  });

  it('keeps the client id and secret', () => {
    expect(
      googleProvider({ clientId: 'id', clientSecret: 'secret' }),
    ).toMatchObject({
      clientId: 'id',
      clientSecret: 'secret',
    });
  });
});

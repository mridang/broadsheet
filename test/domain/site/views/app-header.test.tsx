import { describe, expect, it } from '@jest/globals';

import { AccountPanel, AppHeader } from '@/domain/site/views';
import { html } from '../../../helpers/render';
import type { User } from '@/domain/modules/identity';

const OFFERS_TO_SIGN_IN_PATTERN =
  /<a class="[^"]*" href="\/login">Sign in<\/a>/u;
const OPENS_AN_ACCOUNT_MENU_PATTERN =
  /<button type="button" aria-label="Account"/u;
const NAMES_THE_PERSON_AND_PATTERN =
  /<button type="button" class="[^"]*">Sign out<\/button>/u;
const SEARCHES_THE_ARCHIVE_WITH_PATTERN =
  /<form role="search"[^>]*action="\/search" method="get"/u;
const PUTS_THE_MENU_IN_PATTERN =
  /<details[^>]*>[\s\S]*Menu[\s\S]*the menu[\s\S]*<\/details>/u;

const user = (overrides: Partial<User> = {}): User => ({
  id: 1,
  google_sub: 'g1',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  picture: null,
  session_epoch: 0,
  created_at: null,
  ...overrides,
});

describe('AppHeader', () => {
  it('offers to sign in when nobody is', () => {
    const out = html(<AppHeader user={null} menu={null} />);
    expect(out).toMatch(OFFERS_TO_SIGN_IN_PATTERN);
    expect(out).not.toContain('Sign out');
  });

  it('opens an account menu for a signed-in person', () => {
    const out = html(<AppHeader user={user()} menu={null} />);
    expect(out).toMatch(OPENS_AN_ACCOUNT_MENU_PATTERN);
    expect(out).not.toContain('href="/login"');
  });
});

describe('AccountPanel', () => {
  it('names the person and lets them sign out', () => {
    const out = html(<AccountPanel user={user()} />);
    expect(out).toContain('Ada Lovelace');
    expect(out).toMatch(NAMES_THE_PERSON_AND_PATTERN);
    expect(out).toContain('href="/settings"');
  });

  it('falls back to the email when there is no name', () => {
    expect(html(<AccountPanel user={user({ name: null })} />)).toContain(
      'ada@example.com',
    );
  });
});

describe('AppHeader search', () => {
  it('searches the archive with a plain GET form', () => {
    expect(html(<AppHeader user={null} menu={null} />)).toMatch(
      SEARCHES_THE_ARCHIVE_WITH_PATTERN,
    );
  });

  it('puts the menu in a drawer for phones', () => {
    const out = html(<AppHeader user={null} menu={<p>the menu</p>} />);
    expect(out).toMatch(PUTS_THE_MENU_IN_PATTERN);
  });
});

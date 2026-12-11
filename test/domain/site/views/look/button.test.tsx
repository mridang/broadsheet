import { describe, expect, it } from '@jest/globals';

import { IconButton, isServerHref, TextLink } from '@/domain/site/views/look';
import { cssClassesOf, html } from '../../../../helpers/render';

describe('isServerHref', () => {
  it('is true only for our own API routes', () => {
    expect(isServerHref('/auth/login')).toBe(true);
    expect(isServerHref('/app')).toBe(false);
    expect(isServerHref('https://example.com/api/x')).toBe(false);
  });
});

describe('IconButton', () => {
  it('is named by its label', () => {
    const out = html(<IconButton label="More actions">⋯</IconButton>);
    expect(out).toContain('aria-label="More actions"');
    expect(out).not.toContain('title=');
    expect(out).toContain('type="button"');
  });
});

describe('TextLink', () => {
  it('opens another site in a new tab, safely', () => {
    const out = html(<TextLink href="https://a.test/">A</TextLink>);
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('stays in the tab for our own pages and server routes', () => {
    expect(html(<TextLink href="/feeds">F</TextLink>)).not.toContain('target');
    expect(html(<TextLink href="/auth/login">In</TextLink>)).toContain(
      'href="/auth/login"',
    );
  });

  it('drops its own look when bare', () => {
    expect(
      cssClassesOf(
        html(
          <TextLink href="/x" bare className="underline">
            x
          </TextLink>,
        ),
        'a',
      ),
    ).toBe('underline');
  });
});

import { describe, expect, it } from '@jest/globals';

import { Toast } from '@/domain/site/views/look';
import { html } from '../../../../helpers/render';

describe('Toast', () => {
  it('is a polite live region that is there before any message', () => {
    const out = html(<Toast />);
    expect(out).toContain('<output');
    expect(out).toContain('aria-live="polite"');
  });

  it('stays off the printout', () => {
    expect(html(<Toast message="Saved" />)).toContain('print:hidden');
  });
});

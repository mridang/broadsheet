import { describe, expect, it } from '@jest/globals';

import { Card, List, ListItem } from '@/domain/site/views/look';
import { cssClassesOf, html } from '../../../../helpers/render';

describe('Card', () => {
  it('is a padded panel with a hairline edge', () => {
    const classes = cssClassesOf(html(<Card>x</Card>), 'div');
    expect(classes).toContain('rounded-card');
    expect(classes).toContain('border-line');
    expect(classes).toContain('p-5');
  });

  it('lifts under the pointer only when it is interactive', () => {
    expect(cssClassesOf(html(<Card>x</Card>), 'div')).not.toContain(
      'hover:shadow',
    );
    expect(cssClassesOf(html(<Card interactive>x</Card>), 'div')).toContain(
      'hover:shadow-raised',
    );
  });

  it('can be another element and drop its padding', () => {
    const out = html(
      <Card as="section" padding="none">
        x
      </Card>,
    );
    expect(cssClassesOf(out, 'section')).not.toContain('p-5');
  });
});

describe('ListItem', () => {
  it('shows a title, its detail and its actions', () => {
    const out = html(
      <List label="Feeds">
        <ListItem
          title="Hacker News"
          detail="20 stories"
          actions={<button type="button">Go</button>}
        />
      </List>,
    );
    expect(out).toContain('aria-label="Feeds"');
    expect(out).toContain('Hacker News');
    expect(out).toContain('20 stories');
    expect(out).toContain('<button type="button">Go</button>');
  });
});

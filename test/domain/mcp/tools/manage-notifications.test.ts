import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { ToolFailureError } from '@/domain/mcp/tool-failure';
import { callTool } from '@/domain/mcp/tool-calls';
import { dataServices } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { fixtureUser } from '../../fixtures';
import type { Database } from '@/domain/db/client';
import type { ToolContext } from '@/domain/mcp/tool-context';
import type { ToolServices } from '@/domain/mcp/tool-services';
import type { AnswerModel } from '@/domain/modules/inference';
import type { ScrapedItem } from '@/domain/scraping/codec';

let db: Database;
let ctx: ToolContext;
let refresh: jest.Mock<ToolServices['refresh']>;

/** The context of a call by this person, with this model bound when there is one. */
const asCaller = (uid: number, model?: AnswerModel): ToolContext => ({
  user: fixtureUser({ id: uid }),
  services: { openDatabase: () => db, refresh, ...(model && { model }) },
});

/** A scraped story. */
const item = (url: string, title: string): ScrapedItem => ({
  url,
  title,
  source: 'a.test',
  image: '',
  favicon: '',
  summary: `${title} summary`,
  published_at: '2026-11-01T08:00:00Z',
  points: 1,
  body_text: `${title} body`,
});

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  const repo = dataServices(db);
  await repo.identity.upsertUser({ sub: 'g1', email: 'a@b.com' });
  await repo.identity.upsertUser({ sub: 'g2', email: 'c@d.com' });
  refresh = jest.fn<ToolServices['refresh']>();
  ctx = asCaller(1);
});

/** Run a tool by name with arguments parsed as `tools/call` would. */
async function run(name: string, args: Record<string, unknown> = {}) {
  const result = await callTool(
    ctx.user,
    { name, arguments: args },
    ctx.services,
  );
  if (result.isError) {
    throw new ToolFailureError(result.content[0]?.text ?? '');
  }
  return result.structuredContent;
}

/** Follow a feed for person 1 with one edition of stories. */
async function seed(): Promise<{ feedId: number; articleId: number }> {
  const repo = dataServices(db);
  const feed = (await repo.models.feeds.addFeed(1, 'https://a.test/feed'))!;
  await repo.models.reading.writeEdition(feed.source_id, '2026-11-01', [
    item('https://a.test/1', 'Rust ships'),
    item('https://a.test/2', 'Go ships'),
  ]);
  const [article] = await repo.models.feeds.searchArticles(1, {
    q: 'Rust',
    limit: 1,
  });
  return { feedId: feed.id, articleId: article!.id };
}

describe('manage_notifications', () => {
  it('sets, lists and removes a feed’s notifications', async () => {
    const { feedId } = await seed();
    expect(
      await run('manage_notifications', {
        action: 'set',
        feed_id: feedId,
        channels: ['web'],
        filter: 'focus',
      }),
    ).toMatchObject({ created: true, notification: { filter: 'focus' } });
    expect(await run('manage_notifications', { action: 'list' })).toMatchObject(
      { notifications: [{ feed_id: String(feedId), channels: ['web'] }] },
    );
    expect(
      await run('manage_notifications', { action: 'remove', feed_id: feedId }),
    ).toEqual({ removed: true });
  });

  it('needs a feed to set', async () => {
    await expect(
      run('manage_notifications', { action: 'set', channels: ['web'] }),
    ).rejects.toThrow('Send feed_id.');
  });

  it("refuses another person's feed", async () => {
    const other = (await dataServices(db).models.feeds.addFeed(
      2,
      'https://o.test/f',
    ))!;
    await expect(
      run('manage_notifications', {
        action: 'set',
        feed_id: other.id,
        channels: ['web'],
      }),
    ).rejects.toThrow('There is no such feed.');
  });

  it('refuses to remove what is not set', async () => {
    const { feedId } = await seed();
    await expect(
      run('manage_notifications', { action: 'remove', feed_id: feedId }),
    ).rejects.toThrow('That feed has no notifications.');
  });
});

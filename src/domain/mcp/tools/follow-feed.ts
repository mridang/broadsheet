/**
 * @packageDocumentation
 *
 * `follow_feed`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import { feedResource, parseFeedInput } from '@/domain/api/feed-resource';
import { ToolFailureError } from '@/domain/mcp/tool-failure';
import { JsonTool } from '@/domain/mcp/tools/json-tool';
import { checked, id } from '@/domain/mcp/tools/support';
import { dataServices } from '@/domain/services';
import { toolEffects } from '@/lib/mcp';
import type { ToolAnnotations } from '@/lib/mcp';
import type { ToolContext } from '@/domain/mcp/tool-context';

/** What `follow_feed` accepts. */
const SCHEMA = z.object({
  url: z.string().describe('The http or https address of the feed.'),
  section_id: id('section')
    .optional()
    .describe('File the new feed under this section.'),
});

export class FollowFeedTool extends JsonTool<'follow_feed', typeof SCHEMA> {
  readonly name = 'follow_feed';

  readonly title = 'Follow a feed';

  readonly description =
    'Follow an RSS or Atom feed by its address. Following one already followed returns it unchanged.';

  readonly input = SCHEMA;

  readonly annotations: ToolAnnotations = toolEffects.writes();

  protected override async runParsed(
    { url: raw, section_id }: z.infer<typeof SCHEMA>,
    { user, services }: ToolContext,
  ): Promise<object> {
    const uid = user.id;
    const db = services.openDatabase();
    const refresh = services.refresh;
    const { url } = checked(parseFeedInput({ url: raw }));
    const repo = dataServices(db);
    if (
      section_id !== undefined &&
      !(await repo.subscriptions.getSection(uid, section_id))
    ) {
      throw new ToolFailureError('There is no such section.');
    }
    const existing = await repo.models.feeds.getFeedByUrl(uid, url);
    if (existing) {
      return { feed: feedResource(existing), created: false };
    }
    const feed = await repo.models.feeds.addFeed(uid, url);
    if (!feed) {
      throw new ToolFailureError('The feed could not be added.');
    }
    refresh({ id: feed.source_id, url: feed.url });
    const filed =
      section_id === undefined
        ? feed
        : await repo.models.feeds.updateFeed(uid, feed.id, { section_id });
    return { feed: feedResource(filed ?? feed), created: true };
  }
}

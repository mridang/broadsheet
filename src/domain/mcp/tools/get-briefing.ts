/**
 * @packageDocumentation
 *
 * `get_briefing`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import { issueResource } from '@/domain/api/issue-resource';
import { ToolFailureError } from '@/domain/mcp/tool-failure';
import { IssueDates } from '@/domain/modules/editions';
import { JsonTool } from '@/domain/mcp/tools/json-tool';
import { dataServices } from '@/domain/services';
import { todayEdition } from '@/domain/scraping/index';
import { READS } from '@/lib/mcp';
import type { ToolAnnotations } from '@/lib/mcp';
import type { ToolContext } from '@/domain/mcp/tool-context';

const issueDates = new IssueDates();

/** What `get_briefing` accepts. */
const SCHEMA = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u)
    .optional()
    .describe('The day, as YYYY-MM-DD. Leave out for the latest edition.'),
});

export class GetBriefingTool extends JsonTool<'get_briefing', typeof SCHEMA> {
  readonly name = 'get_briefing';

  readonly title = 'Get the daily briefing';

  readonly description =
    "The day's issue: the editor's note when one was written, and the stories by section and feed with their tiers.";

  readonly input = SCHEMA;

  readonly annotations: ToolAnnotations = READS;

  protected override async runParsed(
    { date }: z.infer<typeof SCHEMA>,
    { user, services }: ToolContext,
  ): Promise<object> {
    const uid = user.id;
    const db = services.openDatabase();
    const repo = dataServices(db);
    const editions =
      date === undefined ? await repo.models.feeds.listEditions(uid) : [];
    const day = date ?? editions[0] ?? todayEdition();
    if (!issueDates.isIssueDate(day)) {
      throw new ToolFailureError('That is not a calendar date.');
    }
    return issueResource(await repo.issueFor.run(uid, day, uid));
  }
}

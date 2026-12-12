/**
 * @packageDocumentation
 *
 * `mark_unread`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import { ToolFailureError } from '@/domain/mcp/tool-failure';
import { JsonTool } from '@/domain/mcp/tools/json-tool';
import { id } from '@/domain/mcp/tools/support';
import { dataServices } from '@/domain/services';
import { toolEffects } from '@/lib/mcp';
import type { ToolContext } from '@/domain/mcp/tool-context';
import type { ToolAnnotations } from '@/lib/mcp';

/** What `mark_unread` accepts. */
const SCHEMA = z.object({ article_id: id('article') });

export class MarkUnreadTool extends JsonTool<'mark_unread', typeof SCHEMA> {
  readonly name = 'mark_unread';

  readonly title = 'Mark a story unread';

  readonly description = 'Mark a story the person opened as not read again.';

  readonly input = SCHEMA;

  readonly annotations: ToolAnnotations = toolEffects.writes();

  protected override async runParsed(
    { article_id }: z.infer<typeof SCHEMA>,
    { user, services }: ToolContext,
  ): Promise<object> {
    const uid = user.id;
    const db = services.openDatabase();
    if (!(await dataServices(db).reading.markUnread(uid, article_id))) {
      throw new ToolFailureError('That story is not marked read.');
    }
    return { unread: true };
  }
}

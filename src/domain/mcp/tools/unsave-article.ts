/**
 * @packageDocumentation
 *
 * `unsave_article`. Everything the tool is lives here: what the catalogue says about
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

/** What `unsave_article` accepts. */
const SCHEMA = z.object({ article_id: id('article') });

export class UnsaveArticleTool extends JsonTool<
  'unsave_article',
  typeof SCHEMA
> {
  readonly name = 'unsave_article';

  readonly title = 'Unsave an article';

  readonly description = 'Take an article off the saved list.';

  readonly input = SCHEMA;

  readonly annotations: ToolAnnotations = toolEffects.writes({
    destructive: true,
  });

  protected override async runParsed(
    { article_id }: z.infer<typeof SCHEMA>,
    { user, services }: ToolContext,
  ): Promise<object> {
    const uid = user.id;
    const db = services.openDatabase();
    if (!(await dataServices(db).reading.unsaveArticle(uid, article_id))) {
      throw new ToolFailureError('That article is not saved.');
    }
    return { removed: true };
  }
}

/**
 * @packageDocumentation
 *
 * `remove_classifier`. Everything the tool is lives here: what the catalogue says about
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

/** What `remove_classifier` accepts. */
const SCHEMA = z.object({ classifier_id: id('classifier') });

export class RemoveClassifierTool extends JsonTool<
  'remove_classifier',
  typeof SCHEMA
> {
  readonly name = 'remove_classifier';

  readonly title = 'Remove training';

  readonly description =
    'Remove one like or dislike, by its id from list_classifiers.';

  readonly input = SCHEMA;

  readonly annotations: ToolAnnotations = toolEffects.writes({
    destructive: true,
  });

  protected override async runParsed(
    { classifier_id }: z.infer<typeof SCHEMA>,
    { user, services }: ToolContext,
  ): Promise<object> {
    const uid = user.id;
    const db = services.openDatabase();
    if (
      !(await dataServices(db).filters.removeClassifier(uid, classifier_id))
    ) {
      throw new ToolFailureError('There is no such classifier.');
    }
    return { removed: true };
  }
}

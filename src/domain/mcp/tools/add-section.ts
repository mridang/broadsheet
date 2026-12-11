/**
 * @packageDocumentation
 *
 * `add_section`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import {
  parseSectionInput,
  sectionResource,
} from '@/domain/api/section-resource';
import { ToolFailureError } from '@/domain/mcp/tool-failure';
import { JsonTool } from '@/domain/mcp/tools/json-tool';
import { checked, dropUndefined, id } from '@/domain/mcp/tools/support';
import { dataServices } from '@/domain/services';
import { toolEffects } from '@/lib/mcp';
import type { ToolAnnotations } from '@/lib/mcp';
import type { ToolContext } from '@/domain/mcp/tool-context';

/** What `add_section` accepts. */
const SCHEMA = z.object({
  name: z.string().describe('The heading.'),
  position: z
    .number()
    .int()
    .optional()
    .describe('Where it goes among its sibling sections, from 0.'),
  parent_id: id('parent section')
    .optional()
    .describe('Nest it under this section.'),
});

export class AddSectionTool extends JsonTool<'add_section', typeof SCHEMA> {
  readonly name = 'add_section';

  readonly title = 'Add a section';

  readonly description =
    'Add a heading to group feeds under on the front page, nested under another section when given one.';

  readonly input = SCHEMA;

  readonly annotations: ToolAnnotations = toolEffects.writes();

  protected override async runParsed(
    { parent_id, ...rest }: z.infer<typeof SCHEMA>,
    { user, services }: ToolContext,
  ): Promise<object> {
    const uid = user.id;
    const db = services.openDatabase();
    const { changes } = checked(
      parseSectionInput(
        {
          ...dropUndefined(rest),
          ...(parent_id === undefined ? {} : { parent_id: String(parent_id) }),
        },
        true,
      ),
    );
    const repo = dataServices(db);
    if (
      typeof changes.parent_id === 'number' &&
      !(await repo.subscriptions.canNestUnder(
        uid,
        undefined,
        changes.parent_id,
      ))
    ) {
      throw new ToolFailureError('There is no such parent section.');
    }
    const section = await repo.subscriptions.addSection(
      uid,
      changes.name!,
      changes.position,
      changes.parent_id ?? null,
    );
    return { section: sectionResource(section) };
  }
}

/**
 * @packageDocumentation
 *
 * The tools the archive assistant may call, and the runner that answers them as
 * one person. Every story the runner shows the model is noted, so an answer can
 * cite only those.
 *
 * @example
 * ```ts
 * const tools = new ToolsService({ reads, reading }, uid);
 * const text = await tools.run({ name: 'get_story', arguments: { id: 7 } });
 * ```
 */

export {
  ASSISTANT_TOOLS,
  MAX_RESULTS,
  STORY_LENGTH,
} from '@/domain/modules/tools/model';
export type {
  ToolsAnnotations,
  ToolsPorts,
  ToolsReads,
} from '@/domain/modules/tools/ports';
export { ToolsService } from '@/domain/modules/tools/service';

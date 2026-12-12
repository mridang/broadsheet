/**
 * @packageDocumentation
 *
 * The tools the archive assistant may call, and the runner that answers them as
 * one person. Every story the runner shows the model is noted, so an answer can
 * cite only those. Each story is set out through the block writer the caller
 * passes in, so the archive's fencing of story text applies here too.
 *
 * @example
 * ```ts
 * const tools = new ToolsService({ reads, reading, blocks }, uid);
 * const text = await tools.run({ name: 'get_story', arguments: { id: 7 } });
 * ```
 */

export {
  ASSISTANT_TOOLS,
  MAX_RESULTS,
  STORY_LENGTH,
} from '@/domain/modules/tools/model';
export type { ToolDefinition, ToolCall } from '@/domain/modules/tools/model';
export type {
  ToolsAnnotations,
  ToolsArchiveSummary,
  ToolsArticle,
  ToolsPassage,
  ToolsPassageQuery,
  ToolsPorts,
  ToolsReads,
  ToolsStoryBlocks,
} from '@/domain/modules/tools/ports';
export { ToolsService } from '@/domain/modules/tools/service';

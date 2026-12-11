/**
 * @packageDocumentation
 *
 * The base of this app's tools, which answer with the facts they read.
 *
 * Every tool here returns data rather than a result: the text an assistant sees
 * and the structured content a host reads are both built from those facts, so
 * every tool answers in the same shape and none of them repeats the wrapping. A
 * tool that cannot do what was asked raises a {@link ToolFailureError}, which
 * becomes a refusal the assistant can act on rather than a protocol error.
 */

import { ToolFailureError } from '@/domain/mcp/tool-failure';
import { checked } from '@/domain/mcp/tools/support';
import { McpTool, toolResults } from '@/lib/mcp';
import type { ToolResult } from '@/lib/mcp';
import type { JsonContent, ToolContext } from '@/domain/mcp/tool-context';
import type { z } from 'zod';

/** Whether a value is a plain object, which is the only shape structured content can take. */
function isObject(value: unknown): value is JsonContent {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A tool that answers with the facts it read. */
export abstract class JsonTool<
  TName extends string,
  TInput extends z.ZodObject = z.ZodObject,
> extends McpTool<TName, ToolContext, JsonContent, TInput> {
  /** Run the call and shape what it answered. */
  override async handle(
    args: z.infer<TInput>,
    context: ToolContext,
  ): Promise<ToolResult> {
    try {
      const data = await this.runParsed(args, context);
      const content: JsonContent = isObject(data) ? data : {};
      return toolResults.dataResult(JSON.stringify(data), content);
    } catch (error) {
      if (error instanceof ToolFailureError) {
        return toolResults.errorResult(error.message);
      }
      throw error;
    }
  }

  /**
   * Run the call and answer with the facts it read.
   * @param input - The checked arguments, their defaults filled in.
   * @param context - What the app hands its tools.
   * @throws {ToolFailureError} When the tool cannot do what was asked, in words
   *   the assistant can act on.
   */
  protected abstract runParsed(
    input: z.infer<TInput>,
    context: ToolContext,
  ): Promise<object>;
}

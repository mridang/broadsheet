/**
 * @packageDocumentation
 *
 * The tool-calling loop of a conversation turn with the archive assistant: the
 * model may call tools, each answered by the caller, for a few rounds, then it
 * answers. The model call and the reading of its reply are made through the
 * inference port, so a turn fails with the inference module's error.
 *
 * @example
 * ```ts
 * const agent = new AgentService({ inference });
 * const answer = await agent.converse(env.AI, messages, ASSISTANT_TOOLS, run);
 * ```
 */

export { ASSISTANT_MODEL, MAX_TOOL_ROUNDS } from '@/domain/modules/agent/model';
export type {
  AgentBinding,
  AgentInference,
  AgentMessage,
  AgentPorts,
  AgentReply,
  AgentTool,
  AgentToolCall,
} from '@/domain/modules/agent/ports';
export { AgentService } from '@/domain/modules/agent/service';

/**
 * @packageDocumentation
 *
 * The tool-calling loop of a conversation turn with the archive assistant: the
 * model may call tools, each answered by the caller, for a few rounds, then it
 * answers.
 *
 * @example
 * ```ts
 * const agent = new AgentService({ inference });
 * const answer = await agent.converse(env.AI, messages, ASSISTANT_TOOLS, run);
 * ```
 */

export { MAX_TOOL_ROUNDS } from '@/domain/modules/agent/model';
export type { AgentInference, AgentPorts } from '@/domain/modules/agent/ports';
export { AgentService } from '@/domain/modules/agent/service';

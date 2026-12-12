/**
 * @packageDocumentation
 *
 * A conversation turn with the archive assistant: the model may call tools, each
 * answered by the caller, for up to {@link MAX_TOOL_ROUNDS} rounds, and then it
 * must answer. The calls it asks for are read from its reply, and the calls of
 * one round run in the order it asked. The model itself is reached through the
 * inference module, so this module keeps no state.
 */

import { isObject } from '@/domain/shared/json';
import {
  ASSISTANT_MODEL,
  AnswerUnavailableError,
} from '@/domain/shared/shapes';
import { MAX_TOOL_ROUNDS } from '@/domain/modules/agent/model';
import type { AgentPorts } from '@/domain/modules/agent/ports';
import type {
  AnswerModel,
  ChatMessage,
  ModelReply,
  ToolCall,
  ToolDefinition,
} from '@/domain/shared/shapes';

/** The tool calls in a reply, with their arguments as objects. */
function callsIn(out: ModelReply | null): ToolCall[] {
  const calls = Array.isArray(out?.tool_calls) ? out.tool_calls : [];
  return calls.flatMap((call: unknown) => {
    const c = isObject(call) ? call : {};
    const candidate = c['function'] ?? c;
    const fn = isObject(candidate) ? candidate : {};
    if (typeof fn['name'] !== 'string') {
      return [];
    }
    const raw = fn['arguments'] ?? {};
    const args =
      typeof raw === 'string'
        ? (() => {
            try {
              return JSON.parse(raw) as unknown;
            } catch {
              return {};
            }
          })()
        : raw;
    return [{ name: fn['name'], arguments: isObject(args) ? args : {} }];
  });
}

/** The text of a reply, or {@link AnswerUnavailableError} when there is none. */
function answerOf(out: ModelReply | null): string {
  const response = out?.response;
  if (typeof response !== 'string' || !response.trim()) {
    throw new AnswerUnavailableError('The model gave no answer.');
  }
  return response.trim();
}

/**
 * One round of a turn: asks the model with the tools (none on the last round),
 * runs the calls it made in order, and goes on to the next round until the model
 * answers without calling a tool.
 */
async function round(
  inference: AgentPorts['inference'],
  model: AnswerModel | undefined,
  thread: ChatMessage[],
  tools: readonly ToolDefinition[],
  run: (call: ToolCall) => Promise<string>,
  index: number,
): Promise<string> {
  const offered = index < MAX_TOOL_ROUNDS;
  const out = await inference.ask(model, ASSISTANT_MODEL, {
    messages: [...thread],
    ...(offered ? { tools } : {}),
  });
  const calls = offered ? callsIn(out) : [];
  if (calls.length === 0) {
    return answerOf(out);
  }
  const grown = await calls.reduce<Promise<ChatMessage[]>>(
    async (previous, call) => {
      const so = await previous;
      const content = await run(call);
      return [
        ...so,
        { role: 'assistant', content: JSON.stringify(call) },
        { role: 'tool', name: call.name, content },
      ];
    },
    Promise.resolve(thread),
  );
  return round(inference, model, grown, tools, run, index + 1);
}

/** Runs the tool-calling loop of a conversation turn. */
export class AgentService {
  constructor(readonly ports: AgentPorts) {}

  /**
   * The tool calls in a reply, with their arguments as objects.
   */
  toolCallsOf(out: ModelReply | null): ToolCall[] {
    return callsIn(out);
  }

  /**
   * Runs a conversation turn: the model may call the tools (each answered by
   * `run`) for up to {@link MAX_TOOL_ROUNDS} rounds, then its answer is taken.
   * The last round offers no tools, so the model has to answer. Throws
   * {@link AnswerUnavailableError} when the model cannot be asked or is silent.
   */
  async converse(
    model: AnswerModel | undefined,
    messages: readonly ChatMessage[],
    tools: readonly ToolDefinition[],
    run: (call: ToolCall) => Promise<string>,
  ): Promise<string> {
    return round(this.ports.inference, model, [...messages], tools, run, 0);
  }
}

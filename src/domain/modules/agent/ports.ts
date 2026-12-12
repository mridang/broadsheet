/**
 * @packageDocumentation
 *
 * What the agent module needs from outside itself. Each model round is one call
 * to the model, which belongs to the inference module, so the module asks for
 * that call through {@link AgentInference} and never imports the module. The
 * inference service satisfies the interface as it is.
 */

import type {
  AnswerModel,
  ChatMessage,
  ModelId,
  ModelReply,
  ToolDefinition,
} from '@/domain/shared/shapes';

/** The one model call a turn is built from. */
export interface AgentInference {
  /** Asks the model once; see the inference module for the meaning of each part. */
  ask(
    model: AnswerModel | undefined,
    name: ModelId,
    input: { messages: ChatMessage[]; tools?: readonly ToolDefinition[] },
  ): Promise<ModelReply | null>;
}

/** What the agent module is built from. */
export interface AgentPorts {
  /** The model call each round makes, from the inference module. */
  readonly inference: AgentInference;
}

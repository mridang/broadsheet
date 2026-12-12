/**
 * @packageDocumentation
 *
 * What the agent module needs from outside itself. Each model round is one call
 * to the model, which the inference module makes, so the module asks for that
 * call through {@link AgentInference} and never imports the module. The inference
 * service satisfies the interface as it is. The shapes the turn sends to the
 * model and reads back are declared here, each with the fields the turn carries.
 */

import type { ASSISTANT_MODEL } from '@/domain/modules/agent/model';

/** Who wrote one message the turn sends the model. */
export type AgentRole = 'system' | 'user' | 'assistant' | 'tool';

/** One message the turn sends the model. */
export interface AgentMessage {
  /** Who wrote the message. */
  readonly role: AgentRole;
  /** The text of the message. */
  readonly content: string;
  /** The tool the message answers, when `role` is `tool`. */
  readonly name?: string;
}

/** A tool the model may call, as Workers AI reads it. The turn passes it on unchanged. */
export interface AgentTool {
  /** Always `function`. */
  readonly type: 'function';
  /** The tool's name, description and parameter schema. */
  readonly function: {
    /** The name the model calls the tool by. */
    readonly name: string;
    /** What the tool does and when to use it. */
    readonly description: string;
    /** The JSON Schema of the arguments the tool takes. */
    readonly parameters: {
      /** Always `object`. */
      readonly type: 'object';
      /** The arguments, by name. */
      readonly properties: Readonly<Record<string, unknown>>;
      /** The arguments that must be given. */
      readonly required?: readonly string[];
    };
  };
}

/** The members of a model's reply the turn reads; a reply may carry others. */
export interface AgentReply {
  /** The text of a chat reply. */
  readonly response?: unknown;
  /** The tool calls a chat reply asks for. */
  readonly tool_calls?: unknown;
}

/** A call the model asked for: the tool's name and its arguments. */
export interface AgentToolCall {
  /** The name of the tool the model asked to run. */
  readonly name: string;
  /** The arguments the model gave, as an object. */
  readonly arguments: Readonly<Record<string, unknown>>;
}

/** What a model run gives back to the turn: a reply object, or the byte stream of a streamed one. */
export type AgentOutput = AgentReply | ReadableStream<Uint8Array> | null;

/** The part of the `AI` binding a turn passes on to the inference call. The turn never runs it itself. */
export interface AgentBinding {
  /** Runs the assistant model; the binding is opaque to the turn. */
  run(
    name: typeof ASSISTANT_MODEL,
    input: { messages: AgentMessage[]; tools?: readonly AgentTool[] },
  ): Promise<AgentOutput>;
}

/** The one model call a turn is built from, and the reply reading the inference module does. */
export interface AgentInference {
  /** Asks the model once; see the inference module for the meaning of each part. */
  ask(
    model: AgentBinding | undefined,
    name: typeof ASSISTANT_MODEL,
    input: { messages: AgentMessage[]; tools?: readonly AgentTool[] },
  ): Promise<AgentReply | null>;
  /**
   * The text of a reply. It throws the inference module's error when there is
   * none, so a turn fails with the same error class the reader's page catches.
   */
  replyText(out: AgentReply | null): string;
}

/** What the agent module is built from. */
export interface AgentPorts {
  /** The model call each round makes, from the inference module. */
  readonly inference: AgentInference;
}

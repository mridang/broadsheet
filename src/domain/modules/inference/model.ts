/**
 * @packageDocumentation
 *
 * The Workers AI vocabulary of the app: the model ids it asks for, the chat
 * messages it sends, the reply it reads back, and the one error every caller
 * gets when the model cannot answer. This module is the original of these
 * values. Other modules copy the members they read into their own `model.ts`
 * or `ports.ts`, and their tests assert that each copy equals the value here.
 */

/** Largest recording accepted for a spoken question, in bytes. */
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

/** The model that answers a question about one article, by default. */
export const ANSWER_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

/** The model the archive assistant runs on: it can call tools. */
export const ASSISTANT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

/** The model that thinks before it answers, for Ask AI's `thinking`. */
export const THINKING_MODEL = '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b';

/** The model a reader may pick for Ask AI when they want a mid-sized answer. */
export const MISTRAL_MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';

/** The model that turns speech into text, for spoken questions. */
export const TRANSCRIPTION_MODEL = '@cf/openai/whisper-large-v3-turbo';

/** Any Workers AI text model this app asks for a reply. */
export type ModelId =
  | typeof ANSWER_MODEL
  | typeof ASSISTANT_MODEL
  | typeof THINKING_MODEL
  | typeof MISTRAL_MODEL;

/** Who wrote one message of a chat prompt. */
export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

/** One message of a chat prompt. */
export interface ChatMessage {
  /** Who wrote the message. */
  readonly role: ChatRole;
  /** The text of the message. */
  readonly content: string;
  /** The tool the message answers, when `role` is `tool`. */
  readonly name?: string;
}

/**
 * A tool the model may call, in the shape Workers AI reads. It is the same
 * shape the tools module defines; the copy here is what the binding accepts.
 */
export interface ModelTool {
  /** Always `function`: Workers AI offers only function tools. */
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

/**
 * Thrown when the model could not be asked or gave no answer. The message says
 * why and is logged, never shown. Every module that asks the model throws this
 * one class, so the reader's page can catch it with `instanceof`.
 */
export class AnswerUnavailableError extends Error {
  /** @param message - why the model gave no answer */
  constructor(message: string) {
    super(message);
    this.name = 'AnswerUnavailableError';
  }
}

/** The part of the `AI` binding a model call needs. */
export interface AnswerModel {
  /**
   * Runs one model. A text reply comes back as an object carrying `response`
   * or `tool_calls`; a streamed reply as a byte stream; a transcription as an
   * object carrying `text`. The value is untyped model output, so each caller
   * reads only the members it expects.
   */
  run(
    model: ModelId | typeof TRANSCRIPTION_MODEL,
    input:
      | {
          messages: ChatMessage[];
          tools?: readonly ModelTool[];
          stream?: boolean;
        }
      | { audio: string },
  ): Promise<ModelOutput>;
}

/** The members of a model's reply the app reads; a reply may carry others. */
export interface ModelReply {
  /** The text of a chat reply. */
  readonly response?: unknown;
  /** The tool calls a chat reply asks for. */
  readonly tool_calls?: unknown;
  /** The text of a transcription. */
  readonly text?: unknown;
}

/** What a model run gives back: a reply object, or the byte stream of a streamed one. */
export type ModelOutput = ModelReply | ReadableStream<Uint8Array> | null;

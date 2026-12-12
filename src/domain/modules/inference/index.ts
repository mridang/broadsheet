/**
 * @packageDocumentation
 *
 * The calls the assistant and Ask AI make to Workers AI: one reply, a streamed
 * reply and a transcription. The model binding is passed to each call. The
 * model ids, the chat and reply shapes and the error every caller throws when
 * the model cannot answer are declared here too, and other modules copy them.
 *
 * @example
 * ```ts
 * const inference = new InferenceService();
 * const text = await inference.complete(env.AI, messages);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  ANSWER_MODEL,
  ASSISTANT_MODEL,
  MAX_AUDIO_BYTES,
  MISTRAL_MODEL,
  THINKING_MODEL,
  TRANSCRIPTION_MODEL,
} from '@/domain/modules/inference/model';
export { AnswerUnavailableError } from '@/domain/modules/inference/model';
export type {
  AnswerModel,
  ChatMessage,
  ChatRole,
  ModelId,
  ModelOutput,
  ModelReply,
  ModelTool,
} from '@/domain/modules/inference/model';
export type { InferencePorts } from '@/domain/modules/inference/ports';
export { InferenceService } from '@/domain/modules/inference/service';

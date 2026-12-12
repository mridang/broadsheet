/**
 * @packageDocumentation
 *
 * The calls the assistant and Ask AI make to Workers AI: one reply, a streamed
 * reply and a transcription. The model binding is passed to each call.
 *
 * @example
 * ```ts
 * const inference = new InferenceService();
 * const text = await inference.complete(env.AI, messages);
 * ```
 */

export { MAX_AUDIO_BYTES } from '@/domain/modules/inference/model';
export type { InferencePorts } from '@/domain/modules/inference/ports';
export { InferenceService } from '@/domain/modules/inference/service';
export { AnswerUnavailableError } from '@/domain/shared/shapes';
export type { AnswerModel, ModelReply } from '@/domain/shared/shapes';

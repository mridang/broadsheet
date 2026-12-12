/**
 * @packageDocumentation
 *
 * The archive assistant's conversations: each question and answer a person
 * exchanged with it, the answers cached per article and model, and how many
 * questions of each kind they asked since a moment, which the daily budget
 * counts. The module owns the conversation, message, answer and usage tables.
 * Calling the model is the inference module's work.
 *
 * @example
 * ```ts
 * const assistant = new AssistantService(new AssistantRepository(db));
 * ```
 */

export { AssistantRepository } from '@/domain/modules/assistant/repository';
export { AssistantService } from '@/domain/modules/assistant/service';
export type { AssistantPorts } from '@/domain/modules/assistant/ports';
export type {
  Conversation,
  ConversationSummary,
  Message,
  UsageKind,
} from '@/domain/modules/assistant/model';
export {
  CONVERSATION_TITLE_PATTERN,
  GRAPHEMES,
  TITLE_LENGTH,
} from '@/domain/modules/assistant/model';
export { ConversationTitles } from '@/domain/modules/assistant/model';

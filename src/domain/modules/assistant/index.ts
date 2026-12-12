/**
 * @packageDocumentation
 *
 * The archive assistant's conversations: each question and answer a person
 * exchanged with it, and the title a conversation takes from its first question.
 * The module owns the conversation and message tables. Calling the model is the
 * inference module's work, and the daily budget and preset answers belong to
 * the usage and answers modules.
 *
 * @example
 * ```ts
 * const assistant = new AssistantService(new AssistantRepository(db));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { AssistantRepository } from '@/domain/modules/assistant/repository';
export { AssistantService } from '@/domain/modules/assistant/service';
export type { AssistantPorts } from '@/domain/modules/assistant/ports';
export type {
  Conversation,
  ConversationSummary,
  Message,
} from '@/domain/modules/assistant/model';
export {
  CONVERSATION_TITLE_PATTERN,
  GRAPHEMES,
  TITLE_LENGTH,
} from '@/domain/modules/assistant/model';
export { ConversationTitles } from '@/domain/modules/assistant/model';

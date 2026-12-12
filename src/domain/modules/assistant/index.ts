/**
 * @packageDocumentation
 *
 * The assistant module.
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

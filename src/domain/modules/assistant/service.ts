/**
 * @packageDocumentation
 *
 * What callers ask of the assistant module: a person's conversations with the assistant. Each method is one thing a
 * caller wants done, answered by the module's repository, so a caller never
 * touches the tables.
 */

import type { AssistantRepository } from '@/domain/modules/assistant/repository';

/** The one way into the assistant module's data. It adds no rules of its own yet. */
export class AssistantService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: AssistantRepository) {}

  /** How many questions of `kind` the person asked of the model since `since` (stored time). */
  async usageSince(
    ...args: Parameters<AssistantRepository['usageSince']>
  ): ReturnType<AssistantRepository['usageSince']> {
    return this.store.usageSince(...args);
  }

  /** Note one question asked of the model; a cached answer is noted but not counted. */
  async recordUsage(
    ...args: Parameters<AssistantRepository['recordUsage']>
  ): ReturnType<AssistantRepository['recordUsage']> {
    return this.store.recordUsage(...args);
  }

  /** Add a turn to a conversation. */
  async addMessage(
    ...args: Parameters<AssistantRepository['addMessage']>
  ): ReturnType<AssistantRepository['addMessage']> {
    return this.store.addMessage(...args);
  }

  /** Keep a preset answer, replacing any kept before. */
  async storeAnswer(
    ...args: Parameters<AssistantRepository['storeAnswer']>
  ): ReturnType<AssistantRepository['storeAnswer']> {
    return this.store.storeAnswer(...args);
  }

  /** A preset answer the person was given about an article before, if any. */
  async cachedAnswer(
    ...args: Parameters<AssistantRepository['cachedAnswer']>
  ): ReturnType<AssistantRepository['cachedAnswer']> {
    return this.store.cachedAnswer(...args);
  }

  /** The turns of a conversation, oldest first. */
  async listMessages(
    ...args: Parameters<AssistantRepository['listMessages']>
  ): ReturnType<AssistantRepository['listMessages']> {
    return this.store.listMessages(...args);
  }

  /** The person's conversation with this id, or undefined when it is not theirs. */
  async getConversation(
    ...args: Parameters<AssistantRepository['getConversation']>
  ): ReturnType<AssistantRepository['getConversation']> {
    return this.store.getConversation(...args);
  }

  /** Remove the person's conversation and its turns. True when there was one. */
  async removeConversation(
    ...args: Parameters<AssistantRepository['removeConversation']>
  ): ReturnType<AssistantRepository['removeConversation']> {
    return this.store.removeConversation(...args);
  }

  /** Note a new turn: the conversation is active now, and titled by its first question. */
  async touchConversation(
    ...args: Parameters<AssistantRepository['touchConversation']>
  ): ReturnType<AssistantRepository['touchConversation']> {
    return this.store.touchConversation(...args);
  }

  /** Start a conversation with the assistant. */
  async addConversation(
    ...args: Parameters<AssistantRepository['addConversation']>
  ): ReturnType<AssistantRepository['addConversation']> {
    return this.store.addConversation(...args);
  }

  /** The person's conversations, last active first. */
  async listConversations(
    ...args: Parameters<AssistantRepository['listConversations']>
  ): ReturnType<AssistantRepository['listConversations']> {
    return this.store.listConversations(...args);
  }
}

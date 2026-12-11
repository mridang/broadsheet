/**
 * @packageDocumentation
 *
 * The assistant module's service: what callers ask of it.
 */

import type { AssistantRepository } from '@/domain/modules/assistant/repository';

/** The assistant module. */
export class AssistantService {
  constructor(readonly store: AssistantRepository) {}

  async usageSince(
    ...args: Parameters<AssistantRepository['usageSince']>
  ): ReturnType<AssistantRepository['usageSince']> {
    return this.store.usageSince(...args);
  }

  async recordUsage(
    ...args: Parameters<AssistantRepository['recordUsage']>
  ): ReturnType<AssistantRepository['recordUsage']> {
    return this.store.recordUsage(...args);
  }

  async addMessage(
    ...args: Parameters<AssistantRepository['addMessage']>
  ): ReturnType<AssistantRepository['addMessage']> {
    return this.store.addMessage(...args);
  }

  async storeAnswer(
    ...args: Parameters<AssistantRepository['storeAnswer']>
  ): ReturnType<AssistantRepository['storeAnswer']> {
    return this.store.storeAnswer(...args);
  }

  async cachedAnswer(
    ...args: Parameters<AssistantRepository['cachedAnswer']>
  ): ReturnType<AssistantRepository['cachedAnswer']> {
    return this.store.cachedAnswer(...args);
  }

  async listMessages(
    ...args: Parameters<AssistantRepository['listMessages']>
  ): ReturnType<AssistantRepository['listMessages']> {
    return this.store.listMessages(...args);
  }

  async getConversation(
    ...args: Parameters<AssistantRepository['getConversation']>
  ): ReturnType<AssistantRepository['getConversation']> {
    return this.store.getConversation(...args);
  }

  async removeConversation(
    ...args: Parameters<AssistantRepository['removeConversation']>
  ): ReturnType<AssistantRepository['removeConversation']> {
    return this.store.removeConversation(...args);
  }

  async touchConversation(
    ...args: Parameters<AssistantRepository['touchConversation']>
  ): ReturnType<AssistantRepository['touchConversation']> {
    return this.store.touchConversation(...args);
  }

  async addConversation(
    ...args: Parameters<AssistantRepository['addConversation']>
  ): ReturnType<AssistantRepository['addConversation']> {
    return this.store.addConversation(...args);
  }

  async listConversations(
    ...args: Parameters<AssistantRepository['listConversations']>
  ): ReturnType<AssistantRepository['listConversations']> {
    return this.store.listConversations(...args);
  }
}

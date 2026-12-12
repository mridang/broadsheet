/**
 * @packageDocumentation
 *
 * The assistant module's data access: the queries that read and write only its own
 * tables.
 */

import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { conversations, messages } from '@/domain/db/schema';

import { idsOf } from '@/domain/shared/json';
import { ConversationTitles } from '@/domain/modules/assistant/model';
import type { Database } from '@/domain/db/client';

import type {
  Conversation,
  ConversationSummary,
  Message,
} from '@/domain/modules/assistant/model';

const titles = new ConversationTitles();

/** Reads and writes the tables of the assistant module. */
export class AssistantRepository {
  constructor(readonly db: Database) {}

  /** Start a conversation with the assistant. */
  async addConversation(userId: number): Promise<Conversation> {
    const [row] = await this.db
      .insert(conversations)
      .values({ user_id: userId })
      .returning();
    return row!;
  }

  /** The person's conversation with this id, or undefined when it is not theirs. */
  async getConversation(
    userId: number,
    id: number,
  ): Promise<Conversation | undefined> {
    const [row] = await this.db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.user_id, userId)))
      .limit(1);
    return row;
  }

  /** The turns of a conversation, oldest first. */
  async listMessages(conversationId: number): Promise<Message[]> {
    const rows = await this.db
      .select()
      .from(messages)
      .where(eq(messages.conversation_id, conversationId))
      .orderBy(asc(messages.id));
    return rows.map((row) => this.message(row));
  }

  /** Add a turn to a conversation. */
  async addMessage(
    conversationId: number,
    role: Message['role'],
    content: string,
    citations: readonly number[] = [],
  ): Promise<Message> {
    const [row] = await this.db
      .insert(messages)
      .values({
        conversation_id: conversationId,
        role,
        content,
        citations: JSON.stringify(citations),
      })
      .returning();
    return this.message(row!);
  }

  message(row: typeof messages.$inferSelect): Message {
    return {
      id: row.id,
      role: row.role === 'assistant' ? 'assistant' : 'user',
      content: row.content,
      citations: idsOf(row.citations),
      created_at: row.created_at,
    };
  }

  /** The person's conversations, last active first. */
  async listConversations(userId: number): Promise<ConversationSummary[]> {
    return this.db
      .select()
      .from(conversations)
      .where(eq(conversations.user_id, userId))
      .orderBy(
        desc(
          sql`coalesce(${conversations.updated_at}, ${conversations.created_at})`,
        ),
        desc(conversations.id),
      );
  }

  /** Note a new turn: the conversation is active now, and titled by its first question. */
  async touchConversation(id: number, question: string): Promise<void> {
    await this.db
      .update(conversations)
      .set({
        updated_at: sql`datetime('now')`,
        title: sql`coalesce(${conversations.title}, ${titles.of(question)})`,
      })
      .where(eq(conversations.id, id));
  }

  /** Remove the person's conversation and its turns. True when there was one. */
  async removeConversation(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.user_id, userId)))
      .returning({ id: conversations.id });
    if (removed.length === 0) {
      return false;
    }
    await this.db.delete(messages).where(eq(messages.conversation_id, id));
    return true;
  }
}

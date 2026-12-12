/**
 * @packageDocumentation
 *
 * The assistant module's data access: the queries that read and write only its own
 * tables.
 */

import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { aiUsage, answers, conversations, messages } from '@/domain/db/schema';

import { idsOf } from '@/domain/shared/json';
import { ConversationTitles } from '@/domain/modules/assistant/model';
import type { Database } from '@/domain/db/client';

import type {
  Conversation,
  ConversationSummary,
  Message,
  UsageKind,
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

  /** A preset answer the person was given about an article before, if any. */
  async cachedAnswer(
    userId: number,
    articleId: number,
    questionId: string,
  ): Promise<string | undefined> {
    const [row] = await this.db
      .select({ answer: answers.answer })
      .from(answers)
      .where(
        and(
          eq(answers.user_id, userId),
          eq(answers.article_id, articleId),
          eq(answers.question_id, questionId),
        ),
      )
      .limit(1);
    return row?.answer;
  }

  /** Keep a preset answer, replacing any kept before. */
  async storeAnswer(
    userId: number,
    articleId: number,
    questionId: string,
    answer: string,
  ): Promise<void> {
    await this.db
      .insert(answers)
      .values({
        user_id: userId,
        article_id: articleId,
        question_id: questionId,
        answer,
      })
      .onConflictDoUpdate({
        target: [answers.user_id, answers.article_id, answers.question_id],
        set: { answer, created_at: sql`datetime('now')` },
      });
  }

  /** Note one question asked of the model; a cached answer is noted but not counted. */
  async recordUsage(
    userId: number,
    kind: UsageKind,
    cached = false,
  ): Promise<void> {
    const usage = this.db
      .insert(aiUsage)
      .values({ user_id: userId, kind, cached: cached ? 1 : 0 });
    await usage;
  }

  /** How many questions of `kind` the person asked of the model since `since` (stored time). */
  async usageSince(
    userId: number,
    kind: UsageKind,
    since: string,
  ): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.user_id, userId),
          eq(aiUsage.kind, kind),
          eq(aiUsage.cached, 0),
          sql`${aiUsage.created_at} >= ${since}`,
        ),
      );
    return row?.n ?? 0;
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

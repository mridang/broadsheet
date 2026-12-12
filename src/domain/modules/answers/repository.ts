/**
 * @packageDocumentation
 *
 * Data access for the preset answers a person was given about an article. A
 * preset answer is kept per person, article and question, so asking the same
 * preset again is served from here without a call to the model. It reads and
 * writes only the `answers` table. Import it from this file, not from the barrel,
 * because the barrel is also bundled for the browser.
 */

import { and, eq, sql } from 'drizzle-orm';
import { answers } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';

/** Reads and writes the kept preset answers. */
export class AnswersRepository {
  constructor(readonly db: Database) {}

  /**
   * A preset answer the person was given about an article before, if any.
   *
   * @param userId - the person
   * @param articleId - the article the question was about
   * @param questionId - the preset question's id
   * @returns the kept answer, or undefined when none was kept
   */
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

  /**
   * Keep a preset answer, replacing any kept before for the same person, article
   * and question.
   *
   * @param userId - the person
   * @param articleId - the article the question was about
   * @param questionId - the preset question's id
   * @param answer - the answer the model gave
   */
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
}

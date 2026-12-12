/**
 * @packageDocumentation
 *
 * `ask_archive`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import { messageResource } from '@/domain/api/conversation-resource';
import { ToolFailureError } from '@/domain/mcp/tool-failure';
import { budget } from '@/domain/api/usage';
import { MAX_QUESTION_LENGTH } from '@/domain/modules/answers';
import { AnswerUnavailableError } from '@/domain/modules/inference';
import { JsonTool } from '@/domain/mcp/tools/json-tool';
import { id } from '@/domain/mcp/tools/support';
import { dataServices } from '@/domain/services';
import { toolEffects } from '@/lib/mcp';
import type { ToolAnnotations } from '@/lib/mcp';
import type { ToolContext } from '@/domain/mcp/tool-context';

/** What `ask_archive` accepts. */
const SCHEMA = z.object({
  question: z.string().max(MAX_QUESTION_LENGTH).describe('The question.'),
  conversation_id: id('conversation')
    .optional()
    .describe('Continue this conversation; leave out to start one.'),
});

export class AskArchiveTool extends JsonTool<'ask_archive', typeof SCHEMA> {
  readonly name = 'ask_archive';

  readonly title = 'Ask the archive';

  readonly description =
    "Ask a question answered from the stories in the person's feeds, saves and reads, with the articles it cites. Continue a conversation with its id.";

  readonly input = SCHEMA;

  readonly annotations: ToolAnnotations = toolEffects.writes();

  protected override async runParsed(
    { question, conversation_id }: z.infer<typeof SCHEMA>,
    { user, services }: ToolContext,
  ): Promise<object> {
    const uid = user.id;
    const db = services.openDatabase();
    const model = services.model;
    const asked = question.trim();
    if (!asked) {
      throw new ToolFailureError('question: must not be blank.');
    }
    const repo = dataServices(db);
    const conversation =
      conversation_id === undefined
        ? await repo.assistant.addConversation(uid)
        : await repo.assistant.getConversation(uid, conversation_id);
    if (!conversation) {
      throw new ToolFailureError('There is no such conversation.');
    }
    const quota = await budget(repo, uid, 'assistant');
    if (!quota.remaining) {
      throw new ToolFailureError(
        'You have used all your assistant questions for today. They reset at midnight UTC.',
      );
    }
    const turn = await repo.answerTurn
      .answer(model, uid, conversation.id, asked)
      .catch((error: unknown) => {
        if (error instanceof AnswerUnavailableError) {
          throw new ToolFailureError(
            'The assistant could not answer just now.',
          );
        }
        throw error;
      });
    return {
      conversation_id: String(conversation.id),
      message: messageResource(turn.reply, turn.titles),
    };
  }
}

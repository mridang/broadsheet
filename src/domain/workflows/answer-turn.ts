/**
 * @packageDocumentation
 *
 * One turn of a conversation with the archive assistant. It finds the stories
 * for the question, lets the model search further with the assistant's tools,
 * charges the question to the person's daily budget, and keeps the question and
 * the answer as turns. The answer cites only the stories it was shown, and the
 * conversation is titled by its first question. Nothing is kept if the model
 * fails, so the person can ask again. This spans the assistant, reading, the
 * archive prompts, the agent loop and the tools, so it is a workflow.
 */

import { ASSISTANT_TOOLS, ToolsService } from '@/domain/modules/tools';
import { StoryBlocks } from '@/domain/modules/archive';
import type { AgentService } from '@/domain/modules/agent';
import type { ArchiveService } from '@/domain/modules/archive';
import type { AssistantService, Message } from '@/domain/modules/assistant';
import type { ReadingService } from '@/domain/modules/reading';
import type { AnswerModel } from '@/domain/modules/inference';
import type { ReadingReadModel } from '@/domain/workflows/read-models/reading';
import type { UsageService } from '@/domain/modules/usage';

const stories = new StoryBlocks();

/** A turn the assistant answered: the reply as kept, and the titles of what it was shown. */
export interface AnsweredTurn {
  /** The assistant's reply, as it was kept. */
  readonly reply: Message;
  /** Every story the assistant was shown, by id, with its title. */
  readonly titles: ReadonlyMap<number, string | null>;
}

/** Answers one question in a conversation with the archive assistant. */
export class AnswerTurn {
  /**
   * @param assistant - the conversations and the daily budget
   * @param reading - the reading service, which saves the annotations the tools show
   * @param readings - the reading read model, which finds and reads the stories
   * @param agent - the tool-calling loop of a turn
   * @param archive - the prompts the turn is built from
   */
  constructor(
    readonly assistant: AssistantService,
    readonly reading: ReadingService,
    readonly readings: ReadingReadModel,
    readonly agent: AgentService,
    readonly archive: ArchiveService,
    readonly usage: UsageService,
  ) {}

  /**
   * Answers `question` in the person's conversation with the assistant. Throws
   * the model's error when it fails, keeping nothing.
   *
   * @param model - the Workers AI binding, or undefined when it is not bound
   * @param uid - the person asking
   * @param conversationId - the conversation the question belongs to
   * @param question - the question as the person asked it
   * @param today - the day, as YYYY-MM-DD, for the prompt
   */
  async answer(
    model: AnswerModel | undefined,
    uid: number,
    conversationId: number,
    question: string,
    today: string = new Date().toISOString().slice(0, 10),
  ): Promise<AnsweredTurn> {
    const tools = new ToolsService(
      { reads: this.readings, reading: this.reading, blocks: stories },
      uid,
    );
    const history = await this.assistant.listMessages(conversationId);
    const passages = await this.readings.retrievePassages(uid, question);
    tools.show(passages);
    const answer = await this.agent.converse(
      model,
      this.archive.archivePrompt(passages, history, question, today),
      ASSISTANT_TOOLS,
      async (call) => tools.run(call),
    );
    await this.usage.recordUsage(uid, 'assistant');
    await this.assistant.addMessage(conversationId, 'user', question);
    const reply = await this.assistant.addMessage(
      conversationId,
      'assistant',
      answer,
      this.archive.citedIds(answer, new Set(tools.seen.keys())),
    );
    await this.assistant.touchConversation(conversationId, question);
    return { reply, titles: tools.seen };
  }
}

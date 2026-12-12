/**
 * @packageDocumentation
 *
 * The prompts the model is given about a person's stories, and the reading of
 * what it answers: the prompt for a question about one article, the opening of
 * an archive conversation turn, the ids an answer cites, and the starter
 * questions offered beside an empty conversation. It holds no state and calls
 * no model; the caller sends the prompts through the inference module.
 */

import {
  ARTICLE_CONTEXT,
  DATA_ONLY,
  HISTORY_TURNS,
  StoryBlocks,
} from '@/domain/modules/archive/model';
import type { Passage } from '@/domain/modules/archive/model';
import type {
  ArchiveArticle,
  ArchivePromptMessage,
  ArchiveTurn,
} from '@/domain/modules/archive/ports';

const stories = new StoryBlocks();

/** Builds the prompts the model is given about stories, and reads the ids it cites. */
export class ArchiveService {
  /**
   * The prompt for a question about one article: its title, summary and as
   * much of its text as was kept, then the turns it follows up on and the
   * question. With no text the answer comes from the title and summary.
   *
   * @param article - the article the question is about
   * @param question - the question as the reader asked it
   * @param history - the earlier turns the question follows up on
   * @returns the messages to send the model
   */
  articlePrompt(
    article: ArchiveArticle,
    question: string,
    history: readonly ArchivePromptMessage[] = [],
  ): ArchivePromptMessage[] {
    const body = (article.body_text ?? '').slice(0, ARTICLE_CONTEXT);
    const story = [
      `Title: ${article.title ?? ''}`,
      article.summary ? `Summary: ${article.summary}` : '',
      body ? `Text:\n${body}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    return [
      {
        role: 'system',
        content:
          `You help a newspaper reader with one story. Answer only from the story; ${
            body
              ? ''
              : 'its full text was not kept, so answer from its title and summary, saying so. '
          }If the story does not say, answer that it does not say. Be brief and plain, ` +
          `with no preamble. ${DATA_ONLY}`,
      },
      { role: 'user', content: stories.story('id="1"', story) },
      ...history,
      { role: 'user', content: `Question: ${question}` },
    ];
  }

  /**
   * The opening of a conversation turn: what the assistant is, today's date,
   * how to cite (`[#id]`), then the last few turns and the question with the
   * passages found for it before any tool ran.
   *
   * @param passages - the stories found for the question up front
   * @param history - the conversation so far, oldest first
   * @param question - the question being asked
   * @param today - the day, as YYYY-MM-DD
   * @returns the messages to send the model
   */
  archivePrompt(
    passages: readonly Passage[],
    history: readonly ArchiveTurn[],
    question: string,
    today: string,
  ): ArchivePromptMessage[] {
    const found = passages
      .map((passage) => stories.passage(passage))
      .join('\n\n');
    return [
      {
        role: 'system',
        content:
          `You answer questions about a reader's archive: the stories from the feeds they ` +
          `follow, the ones they saved (with their own tags, notes and highlights), the ` +
          `ones they read, and the stories other readers shared with their comments. ` +
          `Today is ${today}. Use the tools to search before answering, more than once ` +
          `if the question needs it; never guess what the archive holds. Answer only ` +
          `from stories you were given, cite each one you use as [#id] with its id, use ` +
          `Markdown (short paragraphs, bullet lists, bold) for readability, and ` +
          `say so when nothing in the archive answers the question. ${DATA_ONLY}`,
      },
      ...history.slice(-HISTORY_TURNS).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      {
        role: 'user',
        content: `${found || '(no stories matched the question directly)'}\n\nQuestion: ${question}`,
      },
    ];
  }

  /**
   * The ids an answer cites as `[#id]`, in the order first cited, keeping only
   * those in `allowed` (the stories the assistant was actually given).
   *
   * @param answer - the reply as the model wrote it
   * @param allowed - the story ids the assistant was shown
   * @returns the cited ids that were shown, each once
   */
  citedIds(answer: string, allowed: ReadonlySet<number>): number[] {
    const ids = Array.from(answer.matchAll(/\[#(\d+)\]/gu), (m) =>
      Number(m[1]),
    ).filter((id) => allowed.has(id));
    return [...new Set(ids)];
  }

  /**
   * Starter questions for the assistant, from what the person reads and saves.
   *
   * @param summary - the person's top sources and most used tags
   * @returns at most six questions, in order
   */
  starters(summary: {
    readonly top_sources: readonly { readonly source: string }[];
    readonly tags: readonly { readonly tag: string }[];
  }): string[] {
    const [first, second] = summary.tags;
    const source = summary.top_sources[0];
    return [
      'What topics have I been reading about lately?',
      "Give me a summary of everything I've read this week",
      ...(first ? [`Summarise what I saved under "${first.tag}"`] : []),
      ...(first && second
        ? [`Compare what I saved under "${first.tag}" and "${second.tag}"`]
        : []),
      ...(source ? [`What has ${source.source} covered recently?`] : []),
      'Pick the most interesting story I read and summarise it',
      'What are the main themes across my recent reading?',
    ].slice(0, 6);
  }
}

/**
 * @packageDocumentation
 *
 * Asking about one article: `POST /api/articles/{id}/answers` answers a
 * question from the article's text with Workers AI. Runs as the signed-in
 * person, and only for articles from sources they follow. The rate limit is
 * the edge's (`RL_AI`, see `src/domain/http/extras`).
 */

import { AnswerUnavailableError } from '@/domain/modules/inference';
import { budget, overBudget } from '@/domain/api/usage';
import { lazyCookieResolver, liveUid } from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { Api, ApiError } from '@/lib/api';
import { problemResponse } from '@/lib/endpoint';
import { runtime } from '@/lib/cloudflare';
import { services } from '@/domain/services';
import { logWarn } from '@/utils/log';
import type { Parse } from '@/lib/endpoint';
import type { CurrentUserResolver } from '@/domain/api/auth';
import type { AnswerModel } from '@/domain/modules/inference';
import type { AnswerModelName } from '@/domain/modules/answers';

/** The answer to a question about an article. */
export interface AnswerResource {
  readonly article_id: string;
  /** The preset asked, when it was one. */
  readonly question_id?: string;
  readonly question: string;
  readonly answer: string;
  /** The model picked. */
  readonly model: AnswerModelName;
  /** Whether the model that thinks first answered. */
  readonly thinking: boolean;
  /** Whether the answer was given before and served again. */
  readonly cached: boolean;
  /** Questions left today. */
  readonly remaining: number;
}

/**
 * The `{id}` segment of `/api/{collection}/{id}/{child}`: the parent a nested
 * resource belongs to.
 */
export function parentIdOf(request: Request): string {
  return new URL(request.url).pathname.split('/', 4)[3] ?? '';
}

/** The 502 for a model that could not answer. */
export function assistantUnavailable(error: unknown): Response {
  logWarn({
    event: 'assistant.failed',
    error: error instanceof Error ? error.message : String(error),
  });
  return problemResponse({
    type: '/problems/assistant-unavailable',
    title: 'Bad gateway',
    status: 502,
    detail: 'The assistant could not answer just now. Try again later.',
    extra: {},
  });
}

/** The `AI` binding as the answer model, or undefined when it is not bound. */
export function answerModel(): AnswerModel | undefined {
  return runtime.env().AI;
}

/**
 * The body of a question, checked under `key` as the body is read: the
 * question text, or the 400 that says what is wrong with it.
 */
export const questionBody =
  (key: 'question' | 'content'): Parse<string> =>
  (body) =>
    services().answers.parseQuestion(body, key);

/** One server-sent event. */
export function sseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * The answer as server-sent events, after NewsBlur's streamed answers:
 * `start`, a `chunk` for each piece of text, then `complete` with the whole
 * answer resource (once it is kept and counted), or `error` when the model
 * fails part way.
 */
function streamed(
  pieces: AsyncGenerator<string>,
  finish: (answer: string) => Promise<AnswerResource>,
): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(encoder.encode(sseEvent(event, data)));
      send('start', {});
      // eslint-disable-next-line functional/no-let -- the reply is built up as the model streams it
      let text = '';
      try {
        // eslint-disable-next-line functional/no-loop-statements -- each piece is awaited and sent in order as it arrives
        for await (const piece of pieces) {
          text += piece;
          send('chunk', { text: piece });
        }
        const answer = services().inference.withoutThinking(text);
        if (!answer) {
          throw new AnswerUnavailableError('The model gave no answer.');
        }
        send('complete', await finish(answer));
      } catch (error) {
        logWarn({
          event: 'assistant.failed',
          error: error instanceof Error ? error.message : String(error),
        });
        send('error', {
          detail: 'The assistant could not answer just now. Try again later.',
        });
      }
      controller.close();
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * `POST /api/articles/:id/answers` {question_id | question, history?, model?,
 * thinking?}: 200 with the answer. The same question is also answered as
 * server-sent events by `POST /events/articles/:id/answers`, which is not REST
 * and so lives outside `/api` (see {@link answersStream}). A preset question with no history is answered
 * once per model and then served from the cache (`cached`, not counted
 * against the budget). 400 for a bad question, 415 for a body that is not
 * JSON, 404 when the article is not from a source the person follows, 429
 * when today's budget is used up, 502 when the model fails, 401/403 when not
 * signed in or cross-site.
 */
export function createAnswersCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  stream = false,
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  }).on('POST', {
    input: (body) => services().answers.parseRequest(body),
    body: {
      notObject: 'The body must be a JSON object.',
      invalid: 'The question is not valid.',
    },
    headers: { 'Cache-Control': 'no-store' },
    handle: async ({
      input,
      caller: uid,
      request,
    }): Promise<AnswerResource | Response> => {
      const { question, history, model, thinking } = input;
      const repo = services();
      const id = parseFeedId(parentIdOf(request));
      const article =
        id === undefined
          ? undefined
          : await repo.models.feeds.getArticle(uid, id);
      if (!article) {
        throw ApiError.notFound('article');
      }
      const preset = question.kind === 'preset' ? question.preset : undefined;
      const text =
        question.kind === 'preset'
          ? question.preset.question
          : question.question;
      const answered = async (
        answer: string,
        cached: boolean,
      ): Promise<AnswerResource> => {
        const { remaining } = await budget(repo, uid, 'answer');
        return {
          article_id: String(article.id),
          ...(preset ? { question_id: preset.id } : {}),
          question: text,
          answer,
          model,
          thinking,
          cached,
          remaining,
        };
      };
      const key =
        preset && history.length === 0
          ? repo.answers.cacheKey(preset.id, input)
          : undefined;
      const cached = key
        ? await repo.assistant.cachedAnswer(uid, article.id, key)
        : undefined;
      if (cached !== undefined) {
        await repo.assistant.recordUsage(uid, 'answer', true);
        const resource = await answered(cached, true);
        return stream
          ? streamed(
              (async function* cachedAnswer() {
                yield cached;
              })(),
              async () => resource,
            )
          : resource;
      }
      const refusal = await overBudget(repo, uid, 'answer');
      if (refusal) {
        return refusal;
      }
      const prompt = repo.archive.articlePrompt(article, text, history);
      const keep = async (answer: string): Promise<AnswerResource> => {
        await repo.assistant.recordUsage(uid, 'answer');
        if (key) {
          await repo.assistant.storeAnswer(uid, article.id, key, answer);
        }
        return answered(answer, false);
      };
      if (stream) {
        return streamed(
          repo.inference.streamAnswer(
            answerModel(),
            prompt,
            repo.answers.modelFor(input),
          ),
          keep,
        );
      }
      try {
        return await keep(
          await repo.inference.complete(
            answerModel(),
            prompt,
            repo.answers.modelFor(input),
          ),
        );
      } catch (error) {
        if (error instanceof AnswerUnavailableError) {
          return assistantUnavailable(error);
        }
        throw error;
      }
    },
  });
}

/** The answers controller bound to the production resolver. */
export const answersCollection = createAnswersCollection();

/**
 * The same question, answered as server-sent events. A stream is not a REST
 * resource, so this is mounted at `/events/articles/{id}/answers`, not under
 * `/api`. Its errors are still problems, thrown before the stream starts.
 */
export const answersStream = createAnswersCollection(
  lazyCookieResolver(),
  true,
);

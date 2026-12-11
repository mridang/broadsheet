/**
 * @packageDocumentation
 *
 * The archive assistant, after NewsBlur's: `GET`/`POST /api/conversations`
 * list and start conversations, `GET`/`DELETE /api/conversations/{id}` read
 * one back or remove it, `POST /api/conversations/{id}/messages` asks a
 * question, and `GET /api/conversations/suggestions` offers starter questions.
 * An answer searches the person's followed sources, saves and reads with tools
 * ({@link ToolRunner}) and cites the stories it used. Each runs as the
 * signed-in person; a conversation is only ever its owner's.
 */

import { AnswerUnavailableError, starterQuestions } from '@/domain/assistant';
import { answerTurn } from '@/domain/assistant-tools';
import {
  answerModel,
  assistantUnavailable,
  parentIdOf,
  questionBody,
} from '@/domain/api/answers';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import {
  conversationResource,
  conversationSummaryResource,
  messageResource,
} from '@/domain/api/conversation-resource';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/domain/api/feeds';
import { newestPage } from '@/domain/api/paging';
import { overBudget } from '@/domain/api/usage';
import { Api, ApiError } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { getDatabase } from '@/domain/db/client';
import { Repository } from '@/domain/repository';
import type {
  ConversationResource,
  MessageResource,
} from '@/domain/api/conversation-resource';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** No-store, for anything personal. */
const PRIVATE = { 'Cache-Control': 'no-store' };

/** What a question answers with: the conversation's id and the reply. */
interface Posted {
  readonly id: number;
  readonly message: MessageResource;
}

/** Who is calling: the signed-in person's id, as the cookie's live session says. */
const signedIn = (resolver: CurrentUserResolver) => ({
  authenticate: async (request: Request) => liveUid(request, resolver),
});

/**
 * `GET /api/conversations?limit&cursor`: the person's conversations, last
 * active first, without their turns. 400 for a bad limit or cursor.
 *
 * `POST /api/conversations`: start a conversation. 201 with it (no turns yet)
 * and its `Location`.
 *
 * Both answer 401/403 when not signed in or cross-site.
 */
export function createConversationsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: signedIn(resolver),
    origin: (request) => appOrigins.of(request),
  })
    .on('GET', {
      list: true,
      headers: PRIVATE,
      view: conversationSummaryResource,
      handle: async ({ caller: uid, page }) =>
        newestPage(
          await new Repository(getDatabase()).listConversations(uid),
          (c) => ({
            key: c.updated_at ?? c.created_at ?? '',
            id: String(c.id),
          }),
          { after: page.after, limit: page.limit },
        ),
    })
    .on('POST', {
      created: true,
      location: (body: ConversationResource) => `/api/conversations/${body.id}`,
      headers: PRIVATE,
      handle: async ({ caller: uid }) =>
        conversationResource(
          await new Repository(getDatabase()).addConversation(uid),
          [],
        ),
    });
}

/** The conversations controller bound to the production resolver. */
export const conversationsCollection = createConversationsCollection();

/**
 * `GET /api/conversations/:id`: the conversation with its turns.
 *
 * `DELETE /api/conversations/:id`: remove it and its turns. 204.
 *
 * Both answer 404 when it is not the person's, 401/403 when not signed in or
 * cross-site.
 */
export function createConversationItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: signedIn(resolver) })
    .on('GET', {
      missing: 'conversation',
      headers: PRIVATE,
      handle: async ({
        caller: uid,
        request,
      }): Promise<ConversationResource | undefined> => {
        const repo = new Repository(getDatabase());
        const id = parseFeedId(idOf(request));
        const conversation =
          id === undefined ? undefined : await repo.getConversation(uid, id);
        if (!conversation) {
          return undefined;
        }
        const turns = await repo.listMessages(conversation.id);
        return conversationResource(
          conversation,
          turns,
          await repo.articleTitles(turns.flatMap((t) => t.citations)),
        );
      },
    })
    .on('DELETE', {
      handle: async ({ caller: uid, request }) => {
        const id = parseFeedId(idOf(request));
        if (
          id === undefined ||
          !(await new Repository(getDatabase()).removeConversation(uid, id))
        ) {
          throw ApiError.notFound('conversation');
        }
      },
    });
}

/** The conversation-item controller bound to the production resolver. */
export const conversationItem = createConversationItem();

/**
 * `POST /api/conversations/:id/messages` {content}: ask the assistant. It
 * searches the archive with its tools, and the question and the answer are
 * both kept as turns; 201 with the answer, its citations linking to
 * `/article/{id}`, and the conversation's `Location`. 400 for a bad question,
 * 415 for a body that is not JSON, 404 when the conversation is not the
 * person's, 429 when today's budget is used up, 502 when the model fails
 * (nothing is kept), 401/403 when not signed in or cross-site.
 */
export function createMessagesCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: signedIn(resolver),
    origin: (request) => appOrigins.of(request),
  }).on('POST', {
    input: questionBody('content'),
    body: {
      notObject: 'The body must be a JSON object.',
      invalid: 'The question is not valid.',
    },
    created: true,
    headers: PRIVATE,
    location: (result: Posted) => `/api/conversations/${result.id}`,
    view: (result: Posted) => result.message,
    handle: async ({ input: question, caller: uid, request }) => {
      const repo = new Repository(getDatabase());
      const id = parseFeedId(parentIdOf(request));
      const conversation =
        id === undefined ? undefined : await repo.getConversation(uid, id);
      if (!conversation) {
        throw ApiError.notFound('conversation');
      }
      const refusal = await overBudget(repo, uid, 'assistant');
      if (refusal) {
        throw refusal;
      }
      try {
        const { reply, titles } = await answerTurn(
          repo,
          uid,
          conversation.id,
          question,
          answerModel(),
        );
        return {
          id: conversation.id,
          message: messageResource(reply, titles),
        };
      } catch (error) {
        if (error instanceof AnswerUnavailableError) {
          throw assistantUnavailable(error);
        }
        throw error;
      }
    },
  });
}

/** The messages controller bound to the production resolver. */
export const messagesCollection = createMessagesCollection();

/**
 * `GET /api/conversations/suggestions`: starter questions for the assistant,
 * from the sources the person reads most and the tags they save under. 200
 * with `{items}`, 401 when not signed in.
 */
export function createConversationSuggestions(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: signedIn(resolver),
    origin: (request) => appOrigins.of(request),
  }).on('GET', {
    headers: PRIVATE,
    handle: async ({ request, caller: uid }) => {
      const url = new URL(request.url);
      const items = starterQuestions(
        await new Repository(getDatabase()).archiveSummary(uid),
      );
      return {
        self: `${appOrigins.of(request)}${url.pathname}${url.search}`,
        items,
      };
    },
  });
}

/** The conversation-suggestions controller bound to the production resolver. */
export const conversationSuggestions = createConversationSuggestions();

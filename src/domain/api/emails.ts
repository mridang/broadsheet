/**
 * @packageDocumentation
 *
 * Emailing a story to other people through Cloudflare Email Sending, as
 * NewsBlur's "send story by email" does: to several addresses, with the
 * sender's own note, a copy to the sender, replies going to the sender, and a
 * daily quota. Until the sending domain is onboarded and the `EMAIL` binding
 * is in `wrangler.jsonc`, the endpoint answers 503 and the app offers a
 * `mailto:` link instead.
 */

import { lazyCookieResolver, sessionUser } from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { parseEmailInput } from '@/domain/api/outbound-resource';
import { getDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { BRAND_NAME } from '@/app/_brand';
import { storyEmail } from '@/domain/outbound/story-email';
import { Api, ApiError } from '@/lib/api';
import { runtime } from '@/lib/cloudflare';
import { errorMessage, logError } from '@/utils/log';
import type { EmailedStory } from '@/domain/outbound/story-email';
import type { User } from '@/domain/modules/identity';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** The binding and sender address an email needs. */
export type EmailEnvironment = Partial<
  Pick<CloudflareEnv, 'EMAIL' | 'EMAIL_FROM'>
>;

/** How many stories one person may email to others in a day. */
export const DAILY_STORY_EMAILS = 32;

/** The article id in `/api/articles/:id/emails`. */
function articleIdOf(request: Request): number | undefined {
  const segments = new URL(request.url).pathname.split('/');
  return parseFeedId(segments.at(-2) ?? '');
}

/**
 * A `mailto:` address that opens the reader's own mail app with the story
 * filled in: the way to share it while Email Sending is not set up.
 */
export function mailtoLink(article: EmailedStory): string {
  const { subject, text } = storyEmail({ ...article, body_text: null });
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}

/**
 * `POST /api/articles/:id/emails` {to, comment?, copy_me?}: email the story
 * to up to ten addresses, with the sender's note, a copy to the sender unless
 * `copy_me` is false, and replies going to the sender. 202 once the mail
 * service took it; 400/415 for a bad body, 404 when there is no such article
 * in the person's feeds, 429 once they have emailed 32 stories in a day, 502
 * when the mail service refused, 503 when email is not set up, 401/403 when
 * not signed in or cross-site.
 */
export function createArticleEmails(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  environment: () => EmailEnvironment = () => runtime.env(),
) {
  return new Api<User>({
    auth: { authenticate: async (request) => sessionUser(request, resolver) },
  }).on('POST', {
    input: parseEmailInput,
    body: {
      notObject: 'The email must be a JSON object.',
      invalid: 'The email is not valid.',
    },
    handle: async ({ input, caller: user, request }) => {
      const db = getDatabase();
      const id = articleIdOf(request);
      const article =
        id === undefined
          ? undefined
          : await dataServices(db).models.feeds.getArticle(user.id, id);
      if (!article) {
        throw ApiError.notFound('article');
      }
      const { EMAIL: mail, EMAIL_FROM: from } = environment();
      if (!mail || !from) {
        throw new ApiError(
          503,
          '/problems/unavailable',
          'Service unavailable',
          'Email is not set up on this server.',
          { headers: { 'Retry-After': '86400' } },
        );
      }
      const counts = dataServices(db).notifications;
      if ((await counts.storyEmailsToday(user.id)) >= DAILY_STORY_EMAILS) {
        throw ApiError.rateLimited(
          `You can email ${DAILY_STORY_EMAILS} stories a day.`,
          86_400,
        );
      }
      const sender = input.from_name || user.name || user.email;
      try {
        await mail.send({
          from: { email: from, name: `${sender} via ${BRAND_NAME}` },
          to: [...input.to],
          ...(input.copy_me ? { cc: user.email } : {}),
          replyTo: { email: user.email, name: sender },
          ...storyEmail(article, { sender, comment: input.comment }),
        });
      } catch (error) {
        logError({ event: 'email.failed', error: errorMessage(error) });
        throw new ApiError(
          502,
          '/problems/upstream',
          'Bad gateway',
          'The mail service did not take the email.',
        );
      }
      await counts.recordStoryEmail(user.id, article.id, input.to.length);
      return Response.json({ status: 'accepted' }, { status: 202 });
    },
  });
}

/** The article-email controller bound to the production resolver. */
export const articleEmails = createArticleEmails();

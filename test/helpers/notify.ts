/**
 * @packageDocumentation
 *
 * Arranging the notification tests: a real database with a person, their feeds,
 * stories and browsers, the answering fetch that stands in for push services and
 * webhook receivers, a mail binding that records what it was sent, and the
 * notification workflows wired the way the composition root wires them.
 */

import { dataServices } from '@/domain/services';
import { DAILY_LIMITS, UsageService } from '@/domain/modules/usage';
import { AudienceService } from '@/domain/modules/audience';
import { NoticesService } from '@/domain/modules/notices';
import { SITE_TITLE, SITE_URL } from '@/domain/modules/brand';
import { base64Url } from '@/domain/outbound/tokens';
import { CappedPost } from '@/domain/outbound/post';
import { DeliverStory } from '@/domain/workflows/deliver-story';
import { DeliverWebhooks } from '@/domain/workflows/deliver-webhooks';
import { NotifyNewStories } from '@/domain/workflows/notify-new-stories';
import { PromptMatches } from '@/domain/workflows/prompt-matches';
import { PushToBrowsers } from '@/domain/workflows/push-to-browsers';
import { SendBriefingReady } from '@/domain/workflows/send-briefing-ready';
import { SendIssueReady } from '@/domain/workflows/send-issue-ready';
import { SendNotificationEmail } from '@/domain/workflows/send-notification-email';
import type { NotifyEnvironment } from '@/domain/workflows';
import type { Database } from '@/domain/db/client';
import type {
  SafeFetcher,
  SafeRequestInit,
} from '@/domain/outbound/safe-fetch';
import type { ScrapedItem } from '@/domain/scraping/codec';

/** One request a fetch was asked to make. */
export interface Call {
  readonly url: string;
  readonly init: SafeRequestInit;
}

/** A fetcher answering each call with the next status, recording what was sent. */
export function answering(...statuses: number[]) {
  const calls: Call[] = [];
  const fetcher: SafeFetcher = async (url, init) => {
    calls.push({ url, init });
    return new Response(null, { status: statuses[calls.length - 1] ?? 201 });
  };
  return { fetcher, calls };
}

/** VAPID keys and a browser's keys, as real P-256 pairs. */
export async function keys() {
  const signing = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign'],
  );
  const browser = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const raw = async (key: CryptoKey) =>
    base64Url(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
  const privateJwk = await crypto.subtle.exportKey('jwk', signing.privateKey);
  return {
    env: {
      VAPID_PUBLIC_KEY: await raw(signing.publicKey),
      VAPID_PRIVATE_KEY: privateJwk.d!,
      VAPID_SUBJECT: 'mailto:test@broadsheet.test',
    },
    p256dh: await raw(browser.publicKey),
    auth: base64Url(new Uint8Array(16)),
  };
}

/** A mail binding that records what it was asked to send. */
export function mailbox(fails = false) {
  const sent: (EmailMessage | EmailMessageBuilder)[] = [];
  return {
    sent,
    EMAIL: {
      send: async (
        message: EmailMessage | EmailMessageBuilder,
      ): Promise<EmailSendResult> => {
        if (fails) {
          throw new Error('refused');
        }
        sent.push(message);
        return { messageId: 'm' };
      },
    } satisfies SendEmail,
    EMAIL_FROM: 'paper@broadsheet.test',
  };
}

/** A scraped story with the given address and headline. */
export const story = (url: string, title: string): ScrapedItem => ({
  url,
  title,
  source: '',
  favicon: '',
  summary: 'S',
  image: '',
  published_at: '',
  points: 0,
});

/** Person 1 follows one feed with these stories today, notifying by `channels`. */
export async function notifying(
  db: Database,
  channels: ('web' | 'email' | 'webhook')[],
  filter: 'unread' | 'focus' = 'unread',
  titles: readonly string[] = ['One', 'Two'],
) {
  const repo = dataServices(db);
  const user = await repo.identity.upsertUser({ sub: 'g', email: 'me@b.co' });
  const feed = (await repo.models.feeds.addFeed(
    user.id,
    'https://a.test/f',
    'Feed',
  ))!;
  await repo.models.reading.writeEdition(
    feed.source_id,
    '2026-10-02',
    titles.map((t, index) => story(`https://x/${index}`, t)),
  );
  await repo.notifications.setFeedNotification(user.id, feed.id, {
    filter,
    channels,
  });
  return { user, feed };
}

/** Person 1 follows one feed with these stories today and no feed notifications. */
export async function following(db: Database, titles: readonly string[]) {
  const repo = dataServices(db);
  const user = await repo.identity.upsertUser({ sub: 'g', email: 'me@b.co' });
  const feed = (await repo.models.feeds.addFeed(
    user.id,
    'https://a.test/f',
    'Feed',
  ))!;
  await repo.models.reading.writeEdition(
    feed.source_id,
    '2026-10-02',
    titles.map((t, index) => story(`https://x/${index}`, t)),
  );
  return { user, feed };
}

/**
 * The notification workflows, built over the module services of `db` the way
 * the composition root builds them.
 */
export function notifyWorkflows(db: Database, env: NotifyEnvironment = {}) {
  const repo = dataServices(db, env);
  const post = new CappedPost();
  const pushes = new PushToBrowsers(repo.push, post);
  const hooks = new DeliverWebhooks(repo.webhooks, post);
  const emails = new SendNotificationEmail(repo.notifications);
  const notices = new NoticesService({ name: SITE_TITLE, url: SITE_URL });
  const deliver = new DeliverStory(
    repo.notifications,
    pushes,
    emails,
    hooks,
    notices,
  );
  const promptMatches = new PromptMatches(repo.prompts, repo.rules, {
    remaining: async (userId) =>
      Math.max(
        0,
        DAILY_LIMITS.classifier -
          (await repo.assistant.usageSince(
            userId,
            'classifier',
            new UsageService().day(new Date()).since,
          )),
      ),
    record: async (userId) => repo.assistant.recordUsage(userId, 'classifier'),
  });
  return {
    pushes,
    hooks,
    emails,
    deliver,
    promptMatches,
    sendIssueReady: new SendIssueReady(pushes, notices),
    sendBriefingReady: new SendBriefingReady(pushes, notices),
    notifyNewStories: new NotifyNewStories(
      repo.notifications,
      repo.identity,
      repo.filters,
      repo.rules,
      new AudienceService(),
      deliver,
      promptMatches,
    ),
  };
}

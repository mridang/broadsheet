/**
 * @packageDocumentation
 *
 * Delivering one event to a person's webhooks: each hook that wants the event
 * gets the event as JSON, signed with the hook's secret so the receiver can tell
 * it is ours and recent. A hook that refuses, or cannot be reached, is logged and
 * not counted, and the others still get theirs. The caller decides whether to
 * wait for it: a request sends it after the response has gone.
 */

import { signatureHeaders } from '@/domain/outbound/signature';
import { errorMessage, logError } from '@/utils/log';
import type { CappedPost } from '@/domain/outbound/post';
import type { WebhookEvent, WebhooksService } from '@/domain/modules/webhooks';
import type { SafeFetcher } from '@/domain/outbound/safe-fetch';

const DELIVER_WEBHOOKS_PATTERN = /\.\d{3}Z$/u;

/** Sends a person's events to the webhooks that want them. */
export class DeliverWebhooks {
  /**
   * @param webhooks - the person's hooks, and which events each wants
   * @param post - the capped POST each delivery is sent with
   */
  constructor(
    readonly webhooks: WebhooksService,
    readonly post: CappedPost,
  ) {}

  /**
   * Deliver `event` with `data` to each of the person's webhooks that wants it,
   * signed with the hook's secret. The number delivered.
   *
   * @param userId - the person whose hooks get the event
   * @param event - what happened
   * @param data - the event's payload
   * @param fetcher - the fetch to use; the safe fetch when omitted
   * @param now - the clock that stamps the event; the current time when omitted
   * @returns how many hooks accepted the delivery
   */
  async run(
    userId: number,
    event: WebhookEvent,
    data: unknown,
    fetcher?: SafeFetcher,
    now: () => Date = () => new Date(),
  ): Promise<number> {
    const hooks = await this.webhooks.forEvent(userId, event);
    return hooks.reduce<Promise<number>>(async (previous, hook) => {
      const delivered = await previous;
      const at = now();
      const body = JSON.stringify({
        event,
        occurred_at: at.toISOString().replace(DELIVER_WEBHOOKS_PATTERN, 'Z'),
        data,
      });
      try {
        const answer = await this.post.send(
          hook.url,
          {
            'Content-Type': 'application/json',
            ...(await signatureHeaders(
              hook.secret,
              body,
              Math.floor(at.getTime() / 1000),
            )),
          },
          body,
          fetcher,
        );
        return answer.ok ? delivered + 1 : delivered;
      } catch (error) {
        logError({ event: 'webhook.failed', error: errorMessage(error) });
        return delivered;
      }
    }, Promise.resolve(0));
  }
}

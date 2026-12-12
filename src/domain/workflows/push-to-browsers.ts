/**
 * @packageDocumentation
 *
 * Pushing one notice to every browser a person subscribed, through the Web Push
 * protocol: each browser's message is encrypted for its own keys and signed with
 * the app's VAPID identity, then sent to the browser's push service. A browser
 * the service says is gone is forgotten, so it is not tried again; any other
 * failure is counted and the rest still go out. Nothing is sent without the
 * VAPID keys.
 */

import {
  Aes128GcmEncryptor,
  Es256VapidSigner,
  Hkdf,
  WebCryptoKeyPairSource,
  WebCryptoRandomSource,
  WebPushSender,
} from '@/lib/push';
import { errorMessage, logError } from '@/utils/log';
import { systemClock } from '@/utils/clock';
import type { CappedPost } from '@/domain/outbound/post';
import type { PushPayload, PushTransport } from '@/lib/push';
import type { PushService } from '@/domain/modules/push';
import type { SafeFetcher } from '@/domain/outbound/safe-fetch';

/** The VAPID identity the push needs. */
export interface PushEnvironment {
  readonly VAPID_PUBLIC_KEY?: string;
  readonly VAPID_PRIVATE_KEY?: string;
  readonly VAPID_SUBJECT?: string;
}

/** What one round of pushes came to. */
export interface PushOutcome {
  readonly sent: number;
  readonly failed: number;
  /** Browsers the push service said were gone, now forgotten. */
  readonly removed: number;
}

/** The VAPID identity, when every part of it is set. */
function vapidOf(env: PushEnvironment) {
  const {
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: subject,
  } = env;
  return publicKey && privateKey && subject
    ? { publicKey, privateKey, subject }
    : undefined;
}

/** Sends a notice to each browser a person subscribed. */
export class PushToBrowsers {
  /**
   * @param push - the browsers the person subscribed, which the workflow forgets when they are gone
   * @param post - the capped POST the push service is called with
   */
  constructor(
    readonly push: PushService,
    readonly post: CappedPost,
  ) {}

  /**
   * Push `payload` to every browser the person subscribed, forgetting the ones
   * the push service says are gone. Does nothing when the VAPID keys are not set.
   *
   * @param env - the VAPID identity
   * @param userId - the person to push to
   * @param payload - the notice the browser shows
   * @param fetcher - the fetch to use; the safe fetch when omitted
   * @returns how many browsers got it, failed, or were forgotten
   */
  async run(
    env: PushEnvironment,
    userId: number,
    payload: PushPayload,
    fetcher?: SafeFetcher,
  ): Promise<PushOutcome> {
    const outcome: PushOutcome = { sent: 0, failed: 0, removed: 0 };
    const vapid = vapidOf(env);
    if (!vapid) {
      return outcome;
    }
    const transport: PushTransport = {
      post: async (url, headers, body) => {
        const answer = await this.post.send(url, headers, body, fetcher);
        return { status: answer.ok ? 200 : (answer.status ?? 599) };
      },
    };
    const sender = new WebPushSender({
      signer: new Es256VapidSigner(vapid, systemClock),
      encryptor: new Aes128GcmEncryptor(
        new WebCryptoRandomSource(),
        new WebCryptoKeyPairSource(),
        new Hkdf(),
      ),
      transport,
    });
    const targets = await this.push.list(userId);
    return targets.reduce<Promise<PushOutcome>>(async (previous, target) => {
      const current = await previous;
      try {
        const result = await sender.send(target, payload);
        if (result.gone) {
          await this.push.removeEndpoint(target.endpoint);
          return { ...current, removed: current.removed + 1 };
        }
        return result.status >= 200 && result.status < 300
          ? { ...current, sent: current.sent + 1 }
          : { ...current, failed: current.failed + 1 };
      } catch (error) {
        logError({ event: 'push.failed', error: errorMessage(error) });
        return { ...current, failed: current.failed + 1 };
      }
    }, Promise.resolve(outcome));
  }
}

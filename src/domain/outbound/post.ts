/**
 * @packageDocumentation
 *
 * The one way the app POSTs to a stranger's address: a push service or a
 * webhook receiver. It goes through `safe-fetch`, so the address can only reach
 * the public web; it follows no redirect, reads at most a few bytes of the answer
 * (only its status matters), gives up after ten seconds, and says who is calling
 * in its User-Agent. A refused or unreachable address comes back as a failed
 * answer rather than an exception, and the caller decides what that means.
 */

import { SITE_NAME, SITE_URL } from '@/domain/modules/brand';
import { fetchCapped } from '@/domain/outbound/safe-fetch';
import type { SafeFetcher } from '@/domain/outbound/safe-fetch';

/** How we introduce ourselves to push services and webhook receivers. */
const USER_AGENT = `${SITE_NAME} (+${SITE_URL})`;

/** How long one delivery may take. */
const TIMEOUT_MS = 10_000;

/** The most of a receiver's answer we read (we only want its status). */
const MAX_ANSWER_BYTES = 4096;

/** Sends one POST and reports whether the receiver accepted it. Holds no state. */
export class CappedPost {
  /**
   * POST `body` to `url`, following no redirect.
   *
   * @param url - the receiver's address; anything outside the public web is refused
   * @param headers - the headers to send with the body
   * @param body - the body to send
   * @param fetcher - the fetch to use; the safe fetch when omitted
   * @returns `ok` for a 2xx answer, with the status when the receiver gave one, and no status when it was unreachable
   */
  async send(
    url: string,
    headers: Record<string, string>,
    body: BodyInit,
    fetcher?: SafeFetcher,
  ): Promise<{ readonly ok: boolean; readonly status?: number }> {
    const result = await fetchCapped(url, {
      method: 'POST',
      headers,
      body,
      accept: '*/*',
      acceptsType: () => true,
      maxBytes: MAX_ANSWER_BYTES,
      overflow: 'truncate',
      maxRedirects: 0,
      timeoutMs: TIMEOUT_MS,
      userAgent: USER_AGENT,
      ...(fetcher ? { fetcher } : {}),
    });
    if (result.ok) {
      return { ok: true };
    }
    return result.reason === 'status'
      ? { ok: false, status: result.status }
      : { ok: false };
  }
}

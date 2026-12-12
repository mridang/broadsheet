/**
 * @packageDocumentation
 *
 * `/feed.xml?token=`: a person's saves (optionally one tag), the passages they
 * highlighted, one section, their whole edition or a saved search, as Atom, for
 * a feed reader that has no session. The token says which; only its SHA-256 is
 * stored, so the token in the address is the whole credential. This is a
 * protocol endpoint outside `/api`, so its errors are plain text.
 *
 * The workflow finds the token by its hash, reads the token's stories through
 * the read-token-stories workflow and writes the Atom document with the atom
 * service. It changes no state and holds no rules of its own.
 */

import { BRAND_NAME } from '@/app/_brand';
import { compareText } from '@/domain/shared/intl';
import { sha256Hex } from '@/domain/outbound/tokens';
import type { AtomService } from '@/domain/modules/atom';
import type { TokensService } from '@/domain/modules/tokens';
import type { ReadTokenStories } from '@/domain/workflows/read-token-stories';

const WHEN_PATTERN_2 = /\.\d{3}Z$/u;

/** A plain-text refusal. */
function refuse(status: number, text: string): Response {
  return new Response(`${text}\n`, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/** Answers `GET /feed.xml?token=` with the Atom feed a token names. */
export class ServeFeed {
  /**
   * @param tokens - the tokens service, which finds a token by its hash
   * @param stories - the workflow that reads the stories a token names
   * @param atom - the atom service, which writes the feed
   */
  constructor(
    readonly tokens: TokensService,
    readonly stories: ReadTokenStories,
    readonly atom: AtomService,
  ) {}

  /**
   * Answer the request: the Atom feed, 400 without a token, 404 for a token
   * that is unknown, revoked, or names a section or saved search that is gone.
   * The feed is served privately for five minutes and never indexed.
   *
   * @param request - the request, whose `token` query parameter names the feed
   * @param origin - the site's origin, which the feed's links are built from
   * @param now - the moment of the request, which dates entries that have no date
   * @returns the response to send back
   */
  async serve(
    request: Request,
    origin: string,
    now: Date = new Date(),
  ): Promise<Response> {
    const token = new URL(request.url).searchParams.get('token');
    if (!token) {
      return refuse(400, 'Add ?token= with a feed token.');
    }
    const row = await this.tokens.byHash(await sha256Hex(token));
    const stamp = now.toISOString().replace(WHEN_PATTERN_2, 'Z');
    const content = row
      ? await this.stories.read(row, origin, stamp)
      : undefined;
    if (!row || !content) {
      return refuse(404, 'No such feed.');
    }
    const updated = content.entries.reduce(
      (latest, event) =>
        compareText(event.updated, latest) > 0 ? event.updated : latest,
      content.entries[0]?.updated ?? stamp,
    );
    return new Response(
      this.atom.atomXml({
        id: `${origin}/feed.xml#${row.id}`,
        title: `${BRAND_NAME}: ${content.title}`,
        self: `${origin}/feed.xml`,
        site: content.site ?? origin,
        updated,
        entries: content.entries,
      }),
      {
        headers: {
          'Content-Type': 'application/atom+xml; charset=utf-8',
          'Cache-Control': 'private, max-age=300',
          'X-Robots-Tag': 'noindex',
        },
      },
    );
  }
}

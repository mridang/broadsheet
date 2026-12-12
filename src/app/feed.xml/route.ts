/**
 * A person's saves, a section or their edition as Atom, for feed readers.
 *
 * GET /feed.xml?token= → 200 application/atom+xml.
 *
 * A protocol endpoint outside `/api`; the behaviour lives in `ServeFeed`.
 */

import { services } from '@/domain/services';
import { appOrigins } from '@/lib/cloudflare';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return services().serveFeed.serve(request, appOrigins.of(request));
}

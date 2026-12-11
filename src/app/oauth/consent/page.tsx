/**
 * @packageDocumentation
 *
 * The screen an assistant sends people to when they connect it: who is asking,
 * what it may do, and Approve or Cancel. Signing in first, if needed, returns
 * here. The decision is posted to `/oauth/decision`, which checks everything
 * again. A request the OAuth server does not recognise is shown here as one
 * that has expired, and never sent on to the app.
 */

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { services } from '@/domain/services';
import { getCurrentUser } from '@/domain/session';
import { SCOPE_WRITE } from '@/domain/mcp/app';
import { BrandMark } from '@/components/site/logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { Metadata } from 'next';
import type { ReactElement } from 'react';

export const dynamic = 'force-dynamic';

/** The tab title of the approval screen. */
export const metadata: Metadata = { title: 'Connect an app' };

/** The screen for a request the OAuth server does not know, or that has expired. */
function Expired(): ReactElement {
  return (
    <main id="main" className="px-4">
      <Card
        padding="none"
        className="mx-auto my-10 max-w-md px-6 py-10 shadow-raised sm:my-20 sm:px-10"
      >
        <h1 className="text-2xl font-semibold tracking-tight">
          Can&apos;t connect this app
        </h1>
        <p className="mt-3 text-sm text-muted">
          The request is missing or has expired. Start again from the app.
        </p>
      </Card>
    </main>
  );
}

export default async function ConsentPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<
    Readonly<Record<string, string | readonly string[] | undefined>>
  >;
}>): Promise<ReactElement> {
  const raw = await searchParams;
  const query = new URLSearchParams(
    Object.entries(raw).flatMap(([key, value]) =>
      typeof value === 'string' ? [[key, value]] : [],
    ),
  );
  const user = await getCurrentUser();
  if (!user) {
    const here = `/oauth/consent?${query}`;
    redirect(`/auth/login?returnTo=${encodeURIComponent(here)}`);
  }
  const clientId = query.get('client_id');
  const client = clientId
    ? await services()
        .auth.instance.api.getOAuthClientPublic({
          query: { client_id: clientId },
          headers: await headers(),
        })
        .catch(() => null)
    : null;
  if (!client) {
    return <Expired />;
  }
  const scopes = (query.get('scope') ?? '').split(' ').filter(Boolean);
  const name = client.client_name ?? 'This app';
  const writes = scopes.includes(SCOPE_WRITE);
  return (
    <main id="main" className="px-4">
      <Card
        padding="none"
        className="mx-auto my-10 max-w-md px-6 py-10 shadow-raised sm:my-20 sm:px-10"
      >
        <BrandMark className="size-10" />
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">
          Connect {name}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {name} wants to reach your paper as {user.email}. It will be able to
          read your feeds, editions, saved stories and the archive
          {writes
            ? ', and to follow and unfollow feeds, save stories and train the paper'
            : ''}
          .
        </p>
        <form
          method="post"
          action="/oauth/decision"
          className="mt-8 flex flex-col gap-6"
        >
          <input type="hidden" name="oauth_query" value={query.toString()} />
          <input type="hidden" name="scope" value={scopes.join(' ')} />
          {writes ? (
            <fieldset className="flex flex-col gap-2 text-sm">
              <legend className="mb-2 font-medium">What it may do</legend>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="access"
                  value="write"
                  aria-label="Read and change"
                  defaultChecked
                />
                Read and change
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="access"
                  value="read"
                  aria-label="Read only"
                />
                Read only
              </label>
            </fieldset>
          ) : null}
          <div className="flex gap-3">
            <Button type="submit" name="decision" value="approve">
              Approve
            </Button>
            <Button
              variant="outline"
              type="submit"
              name="decision"
              value="cancel"
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </main>
  );
}

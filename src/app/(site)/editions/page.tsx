import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/domain/session';
import { getDatabase } from '@/domain/db/client';
import { Repository } from '@/domain/repository';
import {
  BLANK,
  EditionForm,
} from '@/app/(site)/editions/_components/edition-form';
import { RemoveEditionButton } from '@/app/(site)/editions/_components/remove-edition-button';
import { PageHeader, PageSection } from '@/components/ui/page-header';
import { CARD } from '@/components/ui/field';
import { EmptyState } from '@/components/ui/notice';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

/** The tab title of the edition manager. */
export const metadata: Metadata = { title: 'Your editions' };

/**
 * The edition manager: the named papers a person keeps beside their daily
 * one, each editable in place, and a form to add another.
 */
export default async function EditionsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  const repo = new Repository(getDatabase());
  const [editions, sections] = await Promise.all([
    repo.listCustomEditions(user.id),
    repo.listSections(user.id),
  ]);
  const options = sections.map((s) => ({ id: s.id, name: s.name }));

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Your editions"
        description="Each edition is its own paper, laid out every day from the stories its rules pick."
      />
      {editions.length > 0 ? null : (
        <div className="mt-8">
          <EmptyState icon="editions" title="No editions yet">
            Make one below to get a second paper beside your daily one.
          </EmptyState>
        </div>
      )}
      <ul className="mt-8 space-y-3">
        {editions.map((event) => (
          <li className={`${CARD} flex items-start gap-4 p-5`} key={event.id}>
            <div className="min-w-0 flex-1">
              <strong className="text-base font-semibold">
                <a
                  className="focus-ring rounded-sm underline-offset-4 hover:underline"
                  href={`/?edition=${event.id}`}
                >
                  {event.name}
                </a>
              </strong>
              <details className="group mt-2">
                <summary className="focus-ring inline-flex list-none items-center gap-1 rounded-sm text-xs font-medium text-muted transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
                  Edit
                  <span
                    aria-hidden="true"
                    className="transition-transform group-open:rotate-90"
                  >
                    ›
                  </span>
                </summary>
                <EditionForm
                  draft={{
                    id: event.id,
                    name: event.name,
                    section_ids: event.section_ids,
                    query: event.query ?? '',
                    tag: event.tag ?? '',
                  }}
                  sections={options}
                />
              </details>
            </div>
            <RemoveEditionButton id={event.id} />
          </li>
        ))}
      </ul>
      <PageSection id="new-edition" title="New edition">
        <div className={`${CARD} p-5`}>
          <EditionForm draft={BLANK} sections={options} />
        </div>
      </PageSection>
    </div>
  );
}

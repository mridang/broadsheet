import { notFound } from 'next/navigation';

import { getCurrentUser } from '@/domain/session';
import { services } from '@/domain/services';
import { IssueDates } from '@/domain/modules/editions';
import { formatEdition } from '@/domain/render/tiers';
import { FrontPage } from '@/app/(site)/_components/front-page';
import { Paper } from '@/app/(site)/_components/paper';
import { loadPersonal } from '@/app/(site)/_components/personal';
import { ReadTracker } from '@/app/(site)/_components/read-tracker';
import { ScrollReader } from '@/app/(site)/_components/scroll-reader';
import { EditionBar } from '@/app/(site)/_components/edition-bar';
import { KeyboardShortcuts } from '@/app/(site)/_components/keyboard-shortcuts';
import type { Metadata } from 'next';

const issueDates = new IssueDates();

export const dynamic = 'force-dynamic';

type Params = Promise<{ date: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { date } = await params;
  return {
    title: issueDates.isIssueDate(date) ? formatEdition(date) : 'Back issue',
  };
}

/**
 * A back issue: the paper as it was stored for that day, or the day laid out
 * live when the daily run stored none. 404 for a day with no edition.
 */
export default async function Edition({
  params,
}: Readonly<{ params: Params }>) {
  const { date } = await params;
  if (!issueDates.isIssueDate(date)) {
    notFound();
  }
  const user = await getCurrentUser();
  const repo = services();
  const ownerId = user ? user.id : await services().ensurePublicUser.run();
  const editions = await repo.models.feeds.listEditions(ownerId);
  if (
    !editions.includes(date) &&
    !(await repo.storedIssue.run(ownerId, date))
  ) {
    notFound();
  }
  const issue = await repo.issueFor.run(ownerId, date, user?.id);
  const personal = user ? await loadPersonal(repo, user.id) : undefined;

  return (
    <FrontPage
      title="Back issue"
      description={`The paper as it was on ${formatEdition(date)}.`}
      bar={<EditionBar selected={date} editions={editions} />}
    >
      <KeyboardShortcuts />
      {personal?.markReadOnOpen ? <ReadTracker /> : null}
      {personal?.markReadOnScroll ? <ScrollReader /> : null}
      <Paper
        layout={issue.layout}
        articles={await repo.issueArticles.run(issue.layout)}
        briefing={issue.briefing}
        personal={personal}
      />
    </FrontPage>
  );
}

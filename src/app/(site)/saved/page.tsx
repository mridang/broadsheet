import { redirect } from 'next/navigation';
import {
  Badge,
  CHIP,
  TextLink,
  Icon,
  MENU_TRIGGER,
  Menu,
  EmptyState,
  PageHeader,
} from '@/domain/site/views/look';

import { getCurrentUser } from '@/domain/session';
import { getDatabase } from '@/domain/db/client';
import { Repository } from '@/domain/repository';
import { hostOf } from '@/domain/render/tiers';
import { TagControls } from '@/app/(site)/saved/_components/tag-controls';
import {
  SaveButton,
  StoryActions,
} from '@/app/(site)/_components/story-actions';
import { StoryRow } from '@/domain/stories/views';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

/** The tab title of the saved stories. */
export const metadata: Metadata = { title: 'Saved stories' };

/**
 * The stories the person kept, newest first, narrowed by `?tag=`, with every
 * tag and its count, and renaming or deleting the tag shown.
 */
export default async function SavedPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ tag?: string }>;
}>) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  const { tag } = await searchParams;
  const repo = new Repository(getDatabase());
  const [saves, tagCounts] = await Promise.all([
    repo.listSaves(user.id, tag || undefined),
    repo.savedTagCounts(user.id),
  ]);

  const heading = tag ? ` tagged “${tag}”` : '';

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={`Saved stories${heading}`}
        description={
          tag ? (
            <TextLink tone="accent" href="/saved">
              All saved stories
            </TextLink>
          ) : (
            'The stories you kept, newest first.'
          )
        }
      />
      {tag ? (
        <div className="mt-6">
          <TagControls tag={tag} />
        </div>
      ) : null}
      {tagCounts.length > 0 ? (
        <nav aria-label="Tags" className="mt-6 flex flex-wrap gap-2">
          {tagCounts.map((t) => (
            <TextLink
              bare
              key={t.tag}
              href={`/saved?tag=${encodeURIComponent(t.tag)}`}
              aria-current={t.tag === tag ? 'page' : undefined}
              className={CHIP}
            >
              {t.tag}
              <span className="tabular-nums opacity-70">{t.count}</span>
            </TextLink>
          ))}
        </nav>
      ) : null}
      {saves.length > 0 ? (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {saves.map(({ article, tags }) => (
            <StoryRow
              key={article.id}
              story={{
                href: article.url,
                external: true,
                title: article.title || article.url,
                meta: [article.source || hostOf(article.url)],
                excerpt: article.summary,
                image: article.image,
              }}
            >
              {tags.map((t) => (
                <TextLink
                  bare
                  key={t}
                  className="focus-ring rounded-full"
                  href={`/saved?tag=${encodeURIComponent(t)}`}
                >
                  <Badge>{t}</Badge>
                </TextLink>
              ))}
              <span className="ml-auto flex items-center gap-1">
                <SaveButton
                  articleId={article.id}
                  saved
                  title={article.title ?? ''}
                />
                <Menu
                  label="More actions"
                  width="w-72"
                  triggerClassName={MENU_TRIGGER}
                  trigger={<Icon name="more" />}
                >
                  <StoryActions
                    source={article.source || hostOf(article.url)}
                    title={article.title ?? ''}
                  />
                </Menu>
              </span>
            </StoryRow>
          ))}
        </ul>
      ) : (
        <div className="mt-8">
          <EmptyState icon="bookmark" title="Nothing saved yet">
            Press Save on a story to keep it here.
          </EmptyState>
        </div>
      )}
    </div>
  );
}

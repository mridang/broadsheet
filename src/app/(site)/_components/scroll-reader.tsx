'use client';

import { useEffect } from 'react';

import { markRead } from '@/app/(site)/_components/story-requests';

/** The stories that can be marked read: those carrying an article id. */
const STORY = 'article[data-article-id]';

/** The story an observation says has left the top of the window, if it has. */
function scrolledPast(
  entry: IntersectionObserverEntry,
): HTMLElement | undefined {
  const card = entry.target;
  const gone = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0;
  return card instanceof HTMLElement && gone ? card : undefined;
}

/** The ids of the stories marked read on this page, so each is marked once. */
class MarkedStories {
  private ids: ReadonlySet<number> = new Set();

  /** Remembers the id; false when it was already remembered. */
  add(id: number): boolean {
    if (this.ids.has(id)) {
      return false;
    }
    this.ids = new Set([...this.ids, id]);
    return true;
  }
}

/** Marks the story read, once, when the reader has scrolled past it. */
function markScrolledPast(
  entry: IntersectionObserverEntry,
  marked: MarkedStories,
): boolean {
  const card = scrolledPast(entry);
  const id = Number(card?.dataset['articleId']);
  if (!card || !id || !marked.add(id)) {
    return false;
  }
  card.classList.add('read');
  markRead(id);
  return true;
}

/**
 * NewsBlur's mark-read-on-scroll: a story is noted as read, and dimmed, once
 * the reader has scrolled past it (it left the top of the window). Renders
 * nothing.
 */
export function ScrollReader(): null {
  useEffect(() => {
    const marked = new MarkedStories();
    const observer = new IntersectionObserver((entries) => {
      Array.from(entries, (entry) => markScrolledPast(entry, marked));
    });
    // eslint-disable-next-line functional/no-loop-statements -- starts observing each story
    for (const card of document.querySelectorAll<HTMLElement>(STORY)) {
      observer.observe(card);
    }
    return () => observer.disconnect();
  }, []);
  return null;
}

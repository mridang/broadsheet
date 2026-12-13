import { stepRate, updatePlayer } from '@/app/(site)/_components/player';
import {
  sectionStep,
  step,
  storiesToMark,
} from '@/app/(site)/_components/shortcuts';
import {
  markManyRead,
  markRead,
  markUnread,
} from '@/app/(site)/_components/story-requests';
import { refreshFeeds } from '@/app/(site)/feeds/_components/feed-requests';

import {
  BODY,
  cardOf,
  desks,
  go,
  take,
} from '@/app/(site)/_components/keyboard-scene';
import type { Scene } from '@/app/(site)/_components/keyboard-scene';

/** The next or previous story. */
export function moveStory(scene: Scene, move: 'next' | 'prev'): void {
  // The arrows scroll the page until a story has focus.
  if (scene.event.key.startsWith('Arrow') && scene.current < 0) {
    return;
  }
  go(scene, step(scene.current, scene.stories.length, move));
}

/** The next or previous section, from the focused story. */
export function moveSection(scene: Scene, move: 'next' | 'prev'): void {
  const zones = [...document.querySelectorAll('section[data-desk]')];
  go(
    scene,
    sectionStep(
      scene.cards.map((c) => zones.findIndex((z) => z.contains(c))),
      scene.current,
      move,
    ),
  );
}

/** Opens the `g` picker of sections. */
export function openPicker(scene: Scene): void {
  take(scene);
  scene.ui.setSections(desks(scene.cards));
  scene.ui.setQuery('');
  scene.ui.picker.current?.showModal();
}

/** Opens the focused story, unless Enter already does it on its link. */
export function openStory(scene: Scene): void {
  if (scene.event.key === 'Enter') {
    return;
  }
  if (scene.current >= 0) {
    take(scene);
    scene.stories[scene.current]?.click();
  }
}

/** Opens the focused story in a background tab. */
export function openInBackground(scene: Scene): void {
  const link = scene.stories[scene.current];
  if (!(link instanceof HTMLAnchorElement)) {
    return;
  }
  take(scene);
  window.open(link.href, '_blank', 'noopener');
}

/** Hides, or shows, everything below the focused story's headline. */
export function setBodyHidden(scene: Scene, hidden: boolean): void {
  const card = cardOf(scene);
  if (!card) {
    return;
  }
  take(scene);
  Array.from(card.querySelectorAll<HTMLElement>(BODY), (part) =>
    part.toggleAttribute('hidden', hidden),
  );
}

/** Marks the focused story read, or unread if it already was. */
export function toggleReadFocused(scene: Scene): void {
  const card = cardOf(scene);
  const id = Number(card?.dataset['articleId']);
  if (!card || !id) {
    return;
  }
  take(scene);
  if (card.toggleAttribute('data-read')) {
    markRead(id);
  } else {
    markUnread(id);
  }
}

/** Marks the stories all, above or below the focused one read. */
export function markRange(
  scene: Scene,
  which: 'read-all' | 'read-above' | 'read-below',
): void {
  const marked = storiesToMark(scene.cards.length, scene.current, which)
    .map((index) => scene.cards[index]!)
    .filter((c) => c.dataset['articleId']);
  if (marked.length === 0) {
    return;
  }
  take(scene);
  Array.from(marked, (c) => c.toggleAttribute('data-read', true));
  markManyRead(marked.map((c) => Number(c.dataset['articleId'])));
}

/** Toggles full screen. */
export function toggleFullscreen(scene: Scene): void {
  take(scene);
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    // Some browsers (iPhone Safari) have no fullscreen request at all.
    const root: Partial<Pick<HTMLElement, 'requestFullscreen'>> =
      document.documentElement;
    void root.requestFullscreen?.();
  }
}

/** Hides, or shows, the top bar. */
export function toggleTopBar(scene: Scene): void {
  const bar = document.querySelector<HTMLElement>('header[data-top-bar]');
  if (!bar) {
    return;
  }
  take(scene);
  bar.toggleAttribute('hidden');
}

/** Reading speed, one step faster or slower. */
export function stepSpeed(scene: Scene, move: 'up' | 'down'): void {
  take(scene);
  updatePlayer((p) => ({ ...p, rate: stepRate(p.rate, move) }));
}

/** Reloads the page once the feeds are refreshed. */
export function refresh(scene: Scene): void {
  take(scene);
  void refreshFeeds()
    .then(() => globalThis.location.reload())
    .catch(() => undefined);
}

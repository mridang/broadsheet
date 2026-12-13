import type { RefObject } from 'react';

import type { Shortcut } from '@/app/(site)/_components/shortcuts';

/** The link that covers each story; focusing it is focusing the story. */
export const STORY = 'article[data-story] > a[data-story-link]';

/** What a collapsed story hides: everything below its headline. */
export const BODY = '[data-part]';

/** A section of the paper, for the `g` picker. */
export type Desk = Readonly<{ name: string; first: number }>;

/** The paper's sections, each with the index of its first story. */
export function desks(cards: readonly HTMLElement[]): Desk[] {
  return [...document.querySelectorAll('section[data-desk]')].flatMap(
    (zone) => {
      const first = cards.findIndex((card) => zone.contains(card));
      const name = zone.querySelector('h3')?.textContent.trim() ?? '';
      return first !== -1 && name ? [{ name, first }] : [];
    },
  );
}

/** Hands focus back to the page's main region, not to nothing. */
export function releaseFocus(): void {
  document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true });
}

/** The page state a key press reaches: the two dialogs and the picker's setters. */
export type Ui = Readonly<{
  help: RefObject<HTMLDialogElement | null>;
  picker: RefObject<HTMLDialogElement | null>;
  setSections: (sections: Desk[]) => void;
  setQuery: (query: string) => void;
}>;

/** One key press with the stories on the page and the one that has focus. */
export type Scene = Readonly<{
  event: KeyboardEvent;
  shortcut: Shortcut;
  stories: readonly HTMLElement[];
  cards: readonly HTMLElement[];
  current: number;
  ui: Ui;
}>;

/** The story card that has focus, if a story does. */
export function cardOf(scene: Scene): HTMLElement | undefined {
  return scene.cards[scene.current];
}

/** Stops the key from doing anything else in the browser. */
export function take(scene: Scene): void {
  scene.event.preventDefault();
}

/** Clicks the control matching `selector` in the focused card, or in `root`. */
export function act(scene: Scene, selector: string, root?: ParentNode): void {
  const control = (root ?? cardOf(scene))?.querySelector<HTMLElement>(selector);
  if (!control) {
    return;
  }
  take(scene);
  control.click();
}

/** Opens a link's address in this page. */
export function visit(scene: Scene, url: string | undefined): void {
  if (!url) {
    return;
  }
  take(scene);
  globalThis.location.assign(url);
}

/** Focuses the story at `to` and scrolls it into view. */
export function go(scene: Scene, to: number): void {
  if (to < 0) {
    return;
  }
  take(scene);
  scene.stories[to]?.focus();
  scene.stories[to]?.scrollIntoView({ block: 'nearest' });
}

/** Whether each card is read, by its `data-read` attribute. */
export function readFlags(scene: Scene): boolean[] {
  return scene.cards.map((c) => Object.hasOwn(c.dataset, 'read'));
}

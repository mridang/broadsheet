import {
  focusedStory,
  isTyping,
  lastUnread,
  nextUnread,
  shortcutFor,
} from '@/app/(site)/_components/shortcuts';
import {
  STORY,
  act,
  cardOf,
  go,
  readFlags,
  releaseFocus,
  take,
  visit,
} from '@/app/(site)/_components/keyboard-scene';
import {
  markRange,
  moveSection,
  moveStory,
  openInBackground,
  openPicker,
  openStory,
  refresh,
  setBodyHidden,
  stepSpeed,
  toggleFullscreen,
  toggleReadFocused,
  toggleTopBar,
} from '@/app/(site)/_components/keyboard-actions';
import type { Shortcut } from '@/app/(site)/_components/shortcuts';

import type { Scene, Ui } from '@/app/(site)/_components/keyboard-scene';

/** What each shortcut does; a key with no entry is left to the browser. */
const HANDLERS: Partial<Readonly<Record<Shortcut, (scene: Scene) => void>>> = {
  next: (scene) => {
    moveStory(scene, 'next');
  },
  prev: (scene) => {
    moveStory(scene, 'prev');
  },
  'next-unread': (scene) => {
    go(scene, nextUnread(readFlags(scene), scene.current));
  },
  'last-unread': (scene) => {
    go(scene, lastUnread(readFlags(scene)));
  },
  'next-section': (scene) => {
    moveSection(scene, 'next');
  },
  'prev-section': (scene) => {
    moveSection(scene, 'prev');
  },
  'go-section': openPicker,
  'older-edition': (scene) => {
    act(scene, 'a[aria-label="Previous day"]', document);
  },
  'newer-edition': (scene) => {
    act(scene, 'a[aria-label="Next day"]', document);
  },
  everything: (scene) => {
    visit(scene, '/');
  },
  deselect: (scene) => {
    if (scene.current >= 0) {
      releaseFocus();
    }
  },
  open: openStory,
  'open-background': openInBackground,
  'full-text': (scene) => {
    act(scene, 'a[data-action="full-text"]');
  },
  collapse: (scene) => {
    setBodyHidden(scene, true);
  },
  expand: (scene) => {
    setBodyHidden(scene, false);
  },
  comments: (scene) => {
    visit(scene, cardOf(scene)?.dataset['commentsUrl']);
  },
  ask: (scene) => {
    const text = cardOf(scene)?.querySelector<HTMLAnchorElement>(
      'a[data-action="full-text"]',
    );
    visit(scene, text ? `${text.href}#ask` : undefined);
  },
  save: (scene) => {
    act(scene, 'button[data-action="save"]');
  },
  listen: (scene) => {
    act(scene, 'button[data-action="listen"]');
  },
  queue: (scene) => {
    act(scene, 'button[data-action="queue"]');
  },
  slower: (scene) => {
    stepSpeed(scene, 'down');
  },
  faster: (scene) => {
    stepSpeed(scene, 'up');
  },
  read: toggleReadFocused,
  'read-all': (scene) => {
    markRange(scene, 'read-all');
  },
  'read-above': (scene) => {
    markRange(scene, 'read-above');
  },
  'read-below': (scene) => {
    markRange(scene, 'read-below');
  },
  reload: (scene) => {
    take(scene);
    globalThis.location.reload();
  },
  refresh,
  search: (scene) => {
    visit(scene, '/search');
  },
  fullscreen: toggleFullscreen,
  masthead: toggleTopBar,
};

/** Handles one key press: help, then, when no dialog is open, its shortcut. */
export function handleKey(event: KeyboardEvent, ui: Ui): void {
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (isTyping(target)) {
    return;
  }
  const shortcut = shortcutFor(event);
  if (!shortcut) {
    return;
  }
  if (shortcut === 'help') {
    event.preventDefault();
    const dialog = ui.help.current;
    if (dialog?.open) {
      dialog.close();
    } else {
      dialog?.showModal();
    }
    return;
  }
  if (ui.help.current?.open || ui.picker.current?.open) {
    return;
  }
  const stories = [...document.querySelectorAll<HTMLElement>(STORY)];
  const cards = stories.map((s) => s.parentElement ?? s);
  const current = focusedStory(cards, document.activeElement);
  HANDLERS[shortcut]?.({ event, shortcut, stories, cards, current, ui });
}

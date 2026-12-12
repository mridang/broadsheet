/**
 * @packageDocumentation
 *
 * What the composer module needs from outside itself. Writing a note needs the
 * Workers AI binding, which the app reads from its environment, and the section
 * rules that say which sections a note has, which come from the sections module.
 * Each is a port here, so this module never imports the module that owns them.
 */

import type { Category, Choice, Preferences } from '@/domain/shared/shapes';

/** The section rules a note is laid out by. */
export interface ComposerSections {
  /** The sections a note has, in the reader's order; the default order when none is given. */
  sectionsOf(
    picks: readonly Choice[],
    prefs?: Pick<Preferences, 'briefing_section_order'>,
  ): Category[];
}

/** What the composer module asks of the rest of the app. */
export interface ComposerPorts {
  /**
   * The Workers AI binding, asked for at each try so a missing binding counts as
   * one failed try, the same as a model error.
   */
  readonly ai: () => Pick<Ai, 'run'>;
  /** The section rules a note is laid out by. */
  readonly sections: ComposerSections;
  /**
   * How a try waits before the next one. Left out, the composer waits in real
   * time; a test passes a wait that returns at once.
   */
  readonly wait?: (ms: number) => Promise<void>;
}

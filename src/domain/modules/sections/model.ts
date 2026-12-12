/**
 * @packageDocumentation
 *
 * The settings a briefing's sections start from. A reader who never chose a
 * section order keeps the paper's default, which the section rules fall back on.
 */

import type { Preferences } from '@/domain/shared/shapes';

/** Preferences that keep the default section order. */
export const DEFAULT_PREFERENCES: Pick<Preferences, 'briefing_section_order'> =
  {
    briefing_section_order: null,
  };

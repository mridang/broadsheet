/**
 * @packageDocumentation
 *
 * Who is told about a story and which stories are told about, as NewsBlur
 * decides it. A feed set to focus notifies only about liked stories, any other
 * feed about everything not disliked; and a person away for longer than
 * {@link INACTIVE_DAYS} is not told anything at all. The service only decides:
 * it reads no table and sends nothing.
 */

import { INACTIVE_DAYS } from '@/domain/modules/audience/model';
import type {
  AudienceFilter,
  StoryScore,
} from '@/domain/modules/audience/model';

/** Decides whether a story is told about, and whether a person is still active. It holds no state. */
export class AudienceService {
  /**
   * Whether a story with this verdict notifies under this filter. A focus feed
   * needs a like; any other needs a verdict that is not a dislike.
   *
   * @param filter - the feed's filter
   * @param score - the story's verdict for the person
   * @returns true when the story notifies
   */
  notifies(filter: AudienceFilter, score: StoryScore): boolean {
    return filter === 'focus' ? score > 0 : score >= 0;
  }

  /**
   * Whether a person last seen on `lastSeen` is still active on `edition`. A
   * person never seen is active, and so is one whose last day cannot be read.
   *
   * @param lastSeen - the day they last used the app (YYYY-MM-DD), if known
   * @param edition - the day of the edition being notified about (YYYY-MM-DD)
   * @returns true when they are still active
   */
  stillActive(lastSeen: string | undefined, edition: string): boolean {
    if (!lastSeen) {
      return true;
    }
    const away = (Date.parse(edition) - Date.parse(lastSeen)) / 86_400_000;
    return away <= INACTIVE_DAYS || Number.isNaN(away);
  }
}

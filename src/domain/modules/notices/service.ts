/**
 * @packageDocumentation
 *
 * The words of the notices the app pushes: that the day's paper is ready, that a
 * briefing is ready, and that a story is new in a feed. Each is a plain value
 * that links to the page it names, so the browser can open it on a tap.
 */

import type { Notice } from '@/domain/modules/notices/model';
import type { NoticesPorts } from '@/domain/modules/notices/ports';

/** Writes the notices the app pushes to a person's browsers. */
export class NoticesService {
  /**
   * @param brand - the name and address of the app the notices speak for
   */
  constructor(readonly brand: NoticesPorts) {}

  /**
   * The notice that the issue for `edition` is ready: it opens that day's paper.
   *
   * @param edition - the day of the issue (YYYY-MM-DD)
   * @returns the notice
   */
  issueReady(edition: string): Notice {
    return {
      title: this.brand.name,
      body: `Your paper for ${edition} is ready.`,
      tag: `issue-${edition}`,
      url: `${this.brand.url}/edition/${edition}`,
    };
  }

  /**
   * The notice that briefing `id`, called `title`, is ready. It opens the
   * briefing itself.
   *
   * @param id - the stored briefing's id
   * @param title - the briefing's title, as the person sees it
   * @returns the notice
   */
  briefingReady(id: number, title: string): Notice {
    return {
      title: this.brand.name,
      body: `${title} is ready.`,
      tag: `briefing-${id}`,
      url: `${this.brand.url}/api/editions/self/briefings/${id}`,
    };
  }

  /**
   * The notice that a new story is in the feed `feedTitle`. It is titled with
   * the feed and opens the story's own page.
   *
   * @param feedTitle - the feed the story came from
   * @param story - the story's id and the headline to show
   * @returns the notice
   */
  storyReady(
    feedTitle: string,
    story: { readonly id: number; readonly headline: string },
  ): Notice {
    return {
      title: feedTitle,
      body: story.headline,
      tag: `story-${story.id}`,
      url: `${this.brand.url}/article/${story.id}`,
    };
  }
}

/**
 * @packageDocumentation
 *
 * The notices the app pushes to a person's browsers: that the day's paper is
 * ready, that a briefing is ready, and that a story is new in a feed. The module
 * writes the words and the links; the push workflows send them.
 *
 * @example
 * ```ts
 * const notices = new NoticesService({ name: 'Broadsheet', url: 'https://example.test' });
 * const issue = notices.issueReady('2026-11-01');
 * const story = notices.storyReady('Feed', { id: 7, headline: 'News' });
 * ```
 */

export type { Notice } from '@/domain/modules/notices/model';
export type { NoticesPorts } from '@/domain/modules/notices/ports';
export { NoticesService } from '@/domain/modules/notices/service';

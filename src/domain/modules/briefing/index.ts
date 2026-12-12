/**
 * @packageDocumentation
 *
 * The briefing's pick: which stories a reader's note covers and under which
 * section each one is filed. It is a pure rule over the candidates it is given,
 * so it reads no table and makes no AI call; writing the note is the composer
 * module's job, and the section and scoring rules come in through ports.
 *
 * Picking: disliked stories never; with the `focus` filter only stories from
 * sources the reader trained the paper to like; unread ones, unless the reader
 * includes read ones or fewer than {@link MIN_BRIEFED} are unread; at most
 * {@link PER_SOURCE} from one source; ranked by weight, coverage, a like, and a
 * boost for sources that rarely publish. Each pick gets the first personal
 * section that fits (widely covered, from a rarely publishing source, a
 * follow-up, a trained match, a long read, else a top story); one the reader
 * turned off files under top stories. The story budget is shared among the
 * personal sections in the reader's order, the first getting most. Keyword
 * sections of the reader's own reserve up to {@link PER_PROMPT} stories each
 * beyond the budget, and the site-wide sections add {@link PER_GLOBAL} each,
 * outside the budget.
 *
 * @example
 * ```ts
 * const briefing = new BriefingService({
 *   sections: new SectionsService(),
 *   scores: { weight, coverageBoost },
 * });
 * const picks = briefing.selectStories(candidates, preferences);
 * ```
 */

export {
  INFREQUENT,
  LONG_READ,
  MAX_PROMPTS,
  MAX_PROMPT_LENGTH,
  MIN_BRIEFED,
  PER_GLOBAL,
  PER_PROMPT,
  PER_SOURCE,
  StoryLength,
} from '@/domain/modules/briefing/model';
export type {
  BriefedArticle,
  Candidate,
  Choice,
  ExtraSections,
} from '@/domain/modules/briefing/model';
export type {
  BriefingPorts,
  BriefingScores,
  BriefingSections,
  ScoredArticle,
  Selection,
} from '@/domain/modules/briefing/ports';
export { BriefingService } from '@/domain/modules/briefing/service';

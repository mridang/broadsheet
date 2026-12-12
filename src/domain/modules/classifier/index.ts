/**
 * @packageDocumentation
 *
 * The classifier module: how a feed's unread stories split into focus, neutral
 * and hidden under a person's training, as NewsBlur's per-feed counts do. The
 * module is pure, so it has one service, no repository and no port.
 *
 * @example
 * ```ts
 * const classifier = new ClassifierService();
 * const counts = classifier.feedVerdictCounts(stories, feed, training, prompted);
 * ```
 */

export type { ClassifierCounts } from '@/domain/modules/classifier/model';
export type { ClassifierPorts } from '@/domain/modules/classifier/ports';
export { ClassifierService } from '@/domain/modules/classifier/service';

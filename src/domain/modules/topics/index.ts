/**
 * @packageDocumentation
 *
 * The topics module: the curated subjects a new reader picks from, each with a
 * few starter feeds. The list is fixed data, and TopicsService looks a topic up
 * by its id. Nothing here reads or writes a table, so there is no repository.
 *
 * @example
 * ```ts
 * const topics = new TopicsService();
 * const technology = topics.byId('technology');
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { TOPICS } from '@/domain/modules/topics/model';
export type { Topic, TopicFeed } from '@/domain/modules/topics/model';
export type { TopicsPorts } from '@/domain/modules/topics/ports';
export { TopicsService } from '@/domain/modules/topics/service';

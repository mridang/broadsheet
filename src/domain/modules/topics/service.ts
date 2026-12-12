/**
 * @packageDocumentation
 *
 * What the rest of the app asks of the starter topics. The service only looks
 * topics up by id, so it holds no state and needs nothing from outside.
 */

import { TOPICS } from '@/domain/modules/topics/model';
import type { Topic } from '@/domain/modules/topics/model';

/** The starter topics a new reader picks from. */
export class TopicsService {
  /**
   * The topic with this id, or undefined when there is none. Ids are matched
   * exactly, so a caller must pass the id as it is listed in TOPICS.
   */
  byId(id: string): Topic | undefined {
    return TOPICS.find((topic) => topic.id === id);
  }
}

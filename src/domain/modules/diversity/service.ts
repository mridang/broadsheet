/**
 * @packageDocumentation
 *
 * Spreads a ranked list out so no feed, site, publisher or topic crowds one
 * block, and no source holds more than a tenth of a long list. The order of the
 * list is kept otherwise. The service holds no state and reads no database.
 */

import {
  BLOCK_SIZE,
  MAX_SOURCE_SHARE,
  MAX_TOPIC_PER_BLOCK,
  SMALL_FEED_FOLLOWERS,
} from '@/domain/modules/diversity/model';
import type { Block, Candidate } from '@/domain/modules/diversity/model';

/** Spreads ranked stories out by feed, site, publisher, topic and story. */
export class DiversityService {
  /**
   * Spread a ranked list out, keeping its order otherwise: the same story
   * (cluster or title) shows once, each block of {@link BLOCK_SIZE} takes one
   * story per feed, site and publisher and at most {@link MAX_TOPIC_PER_BLOCK}
   * of a topic, and the rest wait for the next block. `smallSlots` stories
   * from small feeds lead each block.
   */
  diversify<T extends Candidate>(ranked: readonly T[], smallSlots = 0): T[] {
    const next = (
      remaining: readonly T[],
      clusters: ReadonlySet<number>,
      titles: ReadonlySet<string>,
      out: readonly T[],
    ): T[] => {
      if (remaining.length === 0) {
        return [...out];
      }
      const small = smallSlots
        ? remaining
            .filter(
              (c) => c.followers > 0 && c.followers <= SMALL_FEED_FOLLOWERS,
            )
            .slice(0, smallSlots)
        : [];
      const ordered = [
        ...small,
        ...remaining.filter((c) => !small.includes(c)),
      ];
      const step = (state: Block<T>, c: T): Block<T> => {
        const alreadyUsed =
          (c.cluster !== null && state.clusters.has(c.cluster)) ||
          (c.title && state.titles.has(c.title));
        if (alreadyUsed) {
          return state;
        }
        const capped = c.topic !== 'other';
        const sameFeed =
          state.sources.has(c.source) ||
          (c.domain && state.domains.has(c.domain));
        const samePublisher = c.publisher && state.publishers.has(c.publisher);
        const overTopic =
          capped && (state.topics.get(c.topic) ?? 0) >= MAX_TOPIC_PER_BLOCK;
        if (
          state.block.length >= BLOCK_SIZE ||
          sameFeed ||
          samePublisher ||
          overTopic
        ) {
          return { ...state, deferred: [...state.deferred, c] };
        }
        return {
          block: [...state.block, c],
          deferred: state.deferred,
          sources: new Set([...state.sources, c.source]),
          domains: c.domain
            ? new Set([...state.domains, c.domain])
            : state.domains,
          publishers: c.publisher
            ? new Set([...state.publishers, c.publisher])
            : state.publishers,
          topics: capped
            ? new Map([
                ...state.topics,
                [c.topic, (state.topics.get(c.topic) ?? 0) + 1],
              ])
            : state.topics,
          clusters:
            c.cluster === null
              ? state.clusters
              : new Set([...state.clusters, c.cluster]),
          titles: c.title ? new Set([...state.titles, c.title]) : state.titles,
        };
      };
      const place = (rest: readonly T[], state: Block<T>): Block<T> => {
        const [c, ...others] = rest;
        return c === undefined ? state : place(others, step(state, c));
      };
      const result = place(ordered, {
        block: [],
        deferred: [],
        sources: new Set<number>(),
        domains: new Set<string>(),
        publishers: new Set<string>(),
        topics: new Map<string, number>(),
        clusters,
        titles,
      });
      return result.block.length === 0
        ? [...out]
        : next(result.deferred, result.clusters, result.titles, [
            ...out,
            ...result.block,
          ]);
    };
    return this.capSourceShare(next(ranked, new Set(), new Set(), []));
  }

  /**
   * Drop the lowest-ranked repeats until no feed, site or publisher holds more
   * than {@link MAX_SOURCE_SHARE} of a list of ten or more.
   */
  capSourceShare<T extends Candidate>(list: readonly T[]): T[] {
    if (list.length < 10) {
      return [...list];
    }
    const fields = ['source', 'domain', 'publisher'] as const;
    const limit = Math.max(1, Math.floor(list.length * MAX_SOURCE_SHARE));
    const withinLimit = fields.every((field) =>
      [
        ...Map.groupBy(
          list.filter((c) => c[field]),
          (c) => c[field],
        ).values(),
      ].every((group) => group.length <= limit),
    );
    const keep = (rest: readonly T[], kept: readonly T[]): readonly T[] => {
      const [c, ...others] = rest;
      if (c === undefined) {
        return kept;
      }
      const refused = fields.some(
        (f) => c[f] && kept.filter((k) => k[f] === c[f]).length >= limit,
      );
      return keep(others, refused ? kept : [...kept, c]);
    };
    const filtered = keep(list, []);
    return withinLimit || filtered.length === list.length
      ? [...list]
      : this.capSourceShare([...filtered]);
  }
}

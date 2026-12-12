/**
 * @packageDocumentation
 *
 * The editor's pick of stories for a briefing and the section each one is
 * filed under. The rules are described in the module's barrel.
 */
import { coverageBoost, weight } from '@/domain/render/tiers';
import { isMember } from '@/domain/shared/members';
import {
  CUSTOM_SECTIONS,
  GLOBAL_SECTIONS,
  PERSONAL_SECTIONS,
  wordCount,
} from '@/domain/shared/shapes';
import {
  INFREQUENT,
  LONG_READ,
  MIN_BRIEFED,
  SELECTION_DEFAULTS,
  PER_PROMPT,
  PER_GLOBAL,
  PER_SOURCE,
} from '@/domain/modules/briefing/model';
import type { ExtraSections, Selection } from '@/domain/modules/briefing/model';
import type { BriefingPorts } from '@/domain/modules/briefing/ports';
import type {
  Candidate,
  Choice,
  PersonalSection,
  Preferences,
} from '@/domain/shared/shapes';

/** Picks the stories a briefing covers and files each under its section. */
export class BriefingService {
  constructor(readonly ports: BriefingPorts) {}

  /** The boost a rarely publishing source gets: up to 2x, none above 30 a month. */
  infrequentBoost(monthly: number): number {
    return monthly <= INFREQUENT ? 2 - Math.max(0, monthly) / INFREQUENT : 1;
  }

  /** How strongly a story claims a place in the note. */
  briefingScore(c: Candidate): number {
    return (
      (weight(c.article) + coverageBoost(c.coverage) + (c.liked ? 0.5 : 0)) *
      this.infrequentBoost(c.monthly)
    );
  }

  /** The first personal section a candidate fits, before the reader's switches. */
  personalSection(
    c: Candidate,
    usedClusters: ReadonlySet<number>,
  ): PersonalSection {
    const cluster = c.article.cluster_id;
    if (c.coverage > 1 && (cluster === null || !usedClusters.has(cluster))) {
      return 'widely_covered';
    }
    if (c.monthly <= INFREQUENT) {
      return 'infrequent';
    }
    if (c.followed_up && !c.read) {
      return 'follow_up';
    }
    if (c.liked) {
      return 'classifier_match';
    }
    if (wordCount(c.article) >= LONG_READ) {
      return 'long_read';
    }
    return 'top_stories';
  }

  /**
   * The stories the note covers, in section order, each with its section;
   * empty when fewer than `minimum` qualify.
   */
  selectStories(
    candidates: readonly Candidate[],
    given: Pick<Preferences, 'briefing_story_count' | 'briefing_read_filter'> &
      Partial<Selection>,
    extra: ExtraSections = new Map(),
    minimum: number = MIN_BRIEFED,
  ): Choice[] {
    const { sections } = this.ports;
    const prefs: Selection = { ...SELECTION_DEFAULTS, ...given };
    const allowed = candidates.filter(
      (c) =>
        prefs.briefing_read_filter !== 'focus' || (c.source_liked ?? c.liked),
    );
    const unread = allowed.filter((c) => !c.read);
    const pool =
      prefs.briefing_include_read || unread.length < MIN_BRIEFED
        ? allowed
        : unread;
    const { ranked } = pool
      .toSorted((x, y) => this.briefingScore(y) - this.briefingScore(x))
      .reduce<{ perSource: ReadonlyMap<number, number>; ranked: Candidate[] }>(
        (acc, c) => {
          const n = acc.perSource.get(c.article.source_id) ?? 0;
          return acc.ranked.length >= prefs.briefing_story_count * 3 ||
            n >= PER_SOURCE
            ? acc
            : {
                perSource: new Map(acc.perSource).set(
                  c.article.source_id,
                  n + 1,
                ),
                ranked: [...acc.ranked, c],
              };
        },
        { perSource: new Map<number, number>(), ranked: [] },
      );
    const { filed } = ranked.reduce<{
      used: ReadonlySet<number>;
      filed: Choice[];
    }>(
      (acc, candidate) => {
        const key = this.personalSection(candidate, acc.used);
        const cluster = candidate.article.cluster_id;
        return {
          used:
            key === 'widely_covered' && cluster !== null
              ? new Set(acc.used).add(cluster)
              : acc.used,
          filed: [
            ...acc.filed,
            {
              candidate,
              category: sections.sectionOn(key, prefs) ? key : 'top_stories',
            },
          ],
        };
      },
      { used: new Set(), filed: [] },
    );
    const order = sections.sectionOrder(prefs);
    const personal = order.filter(
      (k) =>
        (PERSONAL_SECTIONS as readonly string[]).includes(k) &&
        sections.sectionOn(k, prefs) &&
        filed.some((f) => f.category === k),
    );
    const quotas = sections.allocate(prefs.briefing_story_count, personal);
    const quoted = personal.flatMap((key) =>
      filed.filter((f) => f.category === key).slice(0, quotas.get(key) ?? 0),
    );
    const chosen = [
      ...quoted,
      ...filed
        .filter((f) => !quoted.includes(f))
        .slice(0, Math.max(0, prefs.briefing_story_count - quoted.length)),
    ];
    if (chosen.length < minimum) {
      return [];
    }
    const { picks: extras } = order.reduce<{
      taken: ReadonlySet<Candidate['article']['id']>;
      urls: ReadonlySet<Candidate['article']['url']>;
      picks: Choice[];
    }>(
      (acc, key) => {
        if (
          !sections.sectionOn(key, prefs) ||
          (!isMember(CUSTOM_SECTIONS, key) && !isMember(GLOBAL_SECTIONS, key))
        ) {
          return acc;
        }
        const isCustom = isMember(CUSTOM_SECTIONS, key);
        const pick = (extra.get(key) ?? [])
          .filter(
            (c) =>
              !acc.taken.has(c.article.id) &&
              !acc.urls.has(c.article.url) &&
              (isCustom || !c.read),
          )
          .slice(0, isCustom ? PER_PROMPT : PER_GLOBAL);
        return {
          taken: acc.taken.union(new Set(pick.map((c) => c.article.id))),
          urls: acc.urls.union(new Set(pick.map((c) => c.article.url))),
          picks: [
            ...acc.picks,
            ...pick.map((c) => ({ candidate: c, category: key })),
          ],
        };
      },
      {
        taken: new Set(chosen.map((c) => c.candidate.article.id)),
        urls: new Set(chosen.map((c) => c.candidate.article.url)),
        picks: [],
      },
    );
    const all = [...chosen, ...extras];
    return order.flatMap((key) => all.filter((c) => c.category === key));
  }
}

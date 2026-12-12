/**
 * @packageDocumentation
 *
 * The shapes the rules module matches with: a notification rule as the
 * notifications module keeps it, and the parts of a story a rule can look at.
 * They are declared here rather than imported, so this module depends on no
 * other. A stored notification rule has every field a {@link Rule} reads, so
 * it can be passed in as one.
 */

/** Longest pattern or phrase a rule may hold. */
export const MAX_RULE_LENGTH = 200;

/** What a rule matches on, as NewsBlur's classifier notifications do. */
export type RuleKind = 'title' | 'author' | 'tag' | 'text' | 'url' | 'prompt';

/** Where a rule looks: one feed, one section, or every feed. */
export type RuleScope = 'feed' | 'section' | 'all';

/**
 * The fields of a notification rule that matching reads. `prompt` rules are
 * judged by Workers AI in the notifications module, so this module never
 * matches them.
 */
export interface Rule {
  readonly kind: RuleKind;
  readonly value: string;
  readonly is_regex: boolean;
  readonly scope: RuleScope;
  readonly feed_id?: number;
  readonly section_id?: number;
}

/**
 * The parts of a story a rule can look at. `author` and `tags` are optional
 * because not every story carries them; a rule on a missing part matches
 * nothing.
 */
export interface RuledStory {
  readonly feed_id: number;
  readonly section_id: number | null;
  readonly title: string | null;
  readonly url: string;
  readonly summary: string | null;
  readonly body_text: string | null;
  readonly author?: string | null;
  readonly tags?: readonly string[];
}

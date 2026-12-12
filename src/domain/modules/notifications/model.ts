/**
 * @packageDocumentation
 *
 * The notifications module's types: how a feed may notify, the rules that pick
 * stories, and the stories they are matched against.
 */

import { isMember } from '@/domain/shared/members';

/** How a feed may notify: a web push, an email, or a webhook `story` event. */
export const NOTIFICATION_CHANNELS = ['web', 'email', 'webhook'] as const;

/** One way of being notified. */
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Which new stories notify: any not disliked (unread), or only liked ones (focus). */
export const NOTIFICATION_FILTERS = ['unread', 'focus'] as const;

/** One notification filter. */
export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number];

/** What a person chose for one feed. */
export interface NotificationSetting {
  readonly filter: NotificationFilter;
  readonly channels: readonly NotificationChannel[];
}

/** A feed that notifies, with what the delivery needs to know about it. */
export interface FeedNotification extends NotificationSetting {
  readonly feed_id: number;
  readonly source_id: number;
  readonly feed_title: string;
}

/** A new story a notification may be about. */
export interface NotifiableStory {
  readonly id: number;
  readonly title: string | null;
  readonly url: string;
  readonly source: string | null;
  readonly summary: string | null;
}

/**
 * What a notification rule matches on, as NewsBlur's classifier notifications
 * do; `prompt` asks Workers AI whether the story matches the reader's words.
 */
export const RULE_KINDS = [
  'title',
  'author',
  'tag',
  'text',
  'url',
  'prompt',
] as const;

/** One kind of rule. */
export type RuleKind = (typeof RULE_KINDS)[number];

/** The kinds a rule may match with a regular expression. */
export const REGEX_KINDS: readonly RuleKind[] = [
  'title',
  'author',
  'text',
  'url',
];

/** Where a rule looks: one feed, one section, or every feed. */
export const RULE_SCOPES = ['feed', 'section', 'all'] as const;

/** One rule scope. */
export type RuleScope = (typeof RULE_SCOPES)[number];

/** What a new rule is. */
export interface NotificationRuleInput {
  readonly kind: RuleKind;
  readonly value: string;
  readonly is_regex: boolean;
  readonly scope: RuleScope;
  readonly feed_id?: number;
  readonly section_id?: number;
  readonly channels: readonly NotificationChannel[];
}

/** A stored rule. */
export interface NotificationRule extends NotificationRuleInput {
  readonly id: number;
  readonly created_at: string | null;
}

/** A new story from any followed feed, with what rules match on. */
export interface FollowedStory extends NotifiableStory {
  readonly feed_id: number;
  readonly section_id: number | null;
  readonly feed_title: string;
  readonly body_text: string | null;
}

/**
 * Reads the channels and the filter a feed notification stores, as the database keeps them.
 */
export const StoredSetting = {
  /**
   * The channels stored for a setting, keeping only the ones this version knows.
   *
   * @param stored - the JSON array the row keeps
   * @returns the known channels, or none when the stored text is not a list
   */
  channels(stored: string): NotificationChannel[] {
    try {
      const parsed: unknown = JSON.parse(stored);
      return Array.isArray(parsed)
        ? parsed.filter((c): c is NotificationChannel =>
            isMember(NOTIFICATION_CHANNELS, c),
          )
        : [];
    } catch {
      return [];
    }
  },

  /**
   * The filter a row stores, unread unless it is focus.
   *
   * @param stored - the filter the row keeps
   * @returns the filter a setting applies
   */
  filterKind(stored: string): NotificationFilter {
    return stored === 'focus' ? 'focus' : 'unread';
  },
} as const;

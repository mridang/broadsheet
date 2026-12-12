/**
 * @packageDocumentation
 *
 * Whether a notification rule matches a story, as NewsBlur's classifier
 * notifications decide: in the rule's scope (one feed, one section or every
 * feed), then a phrase found in the title, text or address, the same author,
 * one of the tags, a regular expression (case-insensitive) over the title,
 * author, text or address, or an AI prompt, which Workers AI judges (see
 * `notify`) rather than this module.
 *
 * NewsBlur stops a slow regular expression with a timer; a Worker has no
 * threads to do that with, so a pattern that can backtrack without end (a
 * quantifier on a group that already repeats, or a back-reference) is refused
 * when the rule is made, and the text it runs over is capped.
 */

import { MAX_RULE_LENGTH } from '@/domain/modules/rules/model';
import type { Rule, RuledStory } from '@/domain/modules/rules/model';

const REGEX_PROBLEM_PATTERN = /\\[1-9]|\\k</u;
const REPEATS_AGROUP_PATTERN = /[+*}]/u;
const REPEATS_AGROUP_PATTERN_2 = /^\s*[+*{?]/u;

/** The most text a regular expression runs over. */
const MAX_MATCHED_TEXT = 20_000;

/**
 * Compiles a rule's pattern case-insensitively and without the u flag, so a
 * pattern people wrote keeps the meaning it had.
 */
function compile(pattern: string): RegExp {
  // eslint-disable-next-line require-unicode-regexp -- people's own patterns keep their non-unicode meaning
  return new RegExp(pattern, 'i');
}

/**
 * Why a pattern cannot be a rule, or undefined when it can: it must compile,
 * and it must not nest quantifiers or refer back to a group.
 */
function problemOf(pattern: string): string | undefined {
  if (pattern.length > MAX_RULE_LENGTH) {
    return 'too long';
  }
  const compiled = (() => {
    try {
      return compile(pattern);
    } catch {
      return null;
    }
  })();
  if (!compiled) {
    return 'not a valid regular expression';
  }
  if (REGEX_PROBLEM_PATTERN.test(pattern)) {
    return 'back-references are not allowed';
  }
  if (repeatsAGroup(pattern)) {
    return 'a repeated group may not itself repeat';
  }
  return undefined;
}

/** Whether `text` matches the rule's value, as a phrase or a pattern. */
function found(rule: Rule, text: string): boolean {
  if (!text) {
    return false;
  }
  if (!rule.is_regex) {
    return text.toLowerCase().includes(rule.value.toLowerCase());
  }
  if (problemOf(rule.value)) {
    return false;
  }
  return compile(rule.value).test(text.slice(0, MAX_MATCHED_TEXT));
}

/** Whether a `(...)` group holding a `+`, `*` or `}` is itself followed by a repeat. */
function repeatsAGroup(pattern: string, from = 0): boolean {
  const open = pattern.indexOf('(', from);
  const close = pattern.indexOf(')', open + 1);
  if (open === -1 || close === -1) {
    return false;
  }
  return (
    (REPEATS_AGROUP_PATTERN.test(pattern.slice(open + 1, close)) &&
      REPEATS_AGROUP_PATTERN_2.test(pattern.slice(close + 1))) ||
    repeatsAGroup(pattern, open + 1)
  );
}

/** Decides whether notification rules apply to stories. It holds no state. */
export class RulesService {
  /**
   * Why a pattern cannot be a rule, or undefined when it can. Call it when a
   * rule is made, so a refused pattern never reaches a match.
   */
  regexProblem(pattern: string): string | undefined {
    return problemOf(pattern);
  }

  /** Whether the story is in the rule's feed, section or anywhere. */
  inScope(rule: Rule, story: RuledStory): boolean {
    if (rule.scope === 'feed') {
      return story.feed_id === rule.feed_id;
    }
    if (rule.scope === 'section') {
      return story.section_id !== null && story.section_id === rule.section_id;
    }
    return true;
  }

  /**
   * Whether the rule matches the story. A `prompt` rule never matches here,
   * because Workers AI judges it elsewhere, and a story outside the rule's
   * scope never matches.
   */
  matchesRule(rule: Rule, story: RuledStory): boolean {
    if (!this.inScope(rule, story)) {
      return false;
    }
    switch (rule.kind) {
      case 'title': {
        return found(rule, story.title ?? '');
      }
      case 'url': {
        return found(rule, story.url);
      }
      case 'text': {
        return found(
          rule,
          [story.summary, story.body_text].filter(Boolean).join(' '),
        );
      }
      case 'author': {
        return rule.is_regex
          ? found(rule, story.author ?? '')
          : !!story.author && story.author === rule.value;
      }
      case 'tag': {
        return (story.tags ?? []).includes(rule.value);
      }
      case 'prompt': {
        return false;
      }
      default: {
        return false;
      }
    }
  }
}

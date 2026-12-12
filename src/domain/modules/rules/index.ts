/**
 * @packageDocumentation
 *
 * Notification rules: whether a rule picks a story, as NewsBlur's classifier
 * notifications decide. A rule holds a phrase or a regular expression, and it
 * looks at the title, author, text, address or tags of a story, within one
 * feed, one section or every feed. The module holds no state and reads no
 * table: the notifications module stores the rules and hands them here, and
 * the API refuses a pattern with {@link RulesService.regexProblem} before it
 * is kept.
 *
 * @example
 * ```ts
 * const rules = new RulesService();
 * const problem = rules.regexProblem('rust|go');
 * const picked = rules.matchesRule(rule, story);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { MAX_RULE_LENGTH } from '@/domain/modules/rules/model';
export type { Rule, RuledStory } from '@/domain/modules/rules/model';
export type { RulesPorts } from '@/domain/modules/rules/ports';
export { RulesService } from '@/domain/modules/rules/service';

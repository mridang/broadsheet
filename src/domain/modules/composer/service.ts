/**
 * @packageDocumentation
 *
 * Writing the briefing: the system and story prompts sent to Workers AI, the
 * model a reader chose, and the retries when the model fails. The note is
 * asked for at the length, in the style and with the model the reader chose,
 * and each try waits longer than the one before.
 */

import { hostOf } from '@/domain/render/tiers';
import { logWarn } from '@/utils/log';
import { isMember } from '@/domain/shared/members';
import { isObject } from '@/domain/shared/json';
import { CUSTOM_SECTIONS, wordCount } from '@/domain/shared/shapes';
import {
  ATTEMPTS,
  BACKOFF,
  BRIEFING_MODEL,
  BRIEFING_MODELS,
  LENGTHS,
  MAX_BRIEFING,
  SECTION_GUIDE,
  STYLES,
} from '@/domain/modules/composer/model';
import type {
  Composed,
  Reply,
  ModelCall,
  Writing,
} from '@/domain/modules/composer/model';
import type { ComposerPorts } from '@/domain/modules/composer/ports';
import type { Category, Choice, Preferences } from '@/domain/shared/shapes';

/** Wait `ms` milliseconds. */
const pause = async (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Writes a reader's briefing with Workers AI. */
export class ComposerService {
  constructor(readonly ports: ComposerPorts) {}

  /** A section's heading and guidance for the model. */
  sectionLine(
    key: Category,
    prompts: readonly string[],
  ): readonly [string, string] {
    if (isMember(CUSTOM_SECTIONS, key)) {
      return [
        `A heading you write from these keywords: ${prompts[CUSTOM_SECTIONS.indexOf(key)] ?? ''}`,
        'Stories found by the reader’s own keywords. Use only stories whose CATEGORY is this section.',
      ];
    }
    return SECTION_GUIDE[key];
  }

  /** What the model is told: the editor's job, the sections, length and style. */
  systemPrompt(
    picks: readonly Choice[],
    given: Pick<Preferences, 'briefing_length' | 'briefing_style'> &
      Partial<Writing>,
  ): string {
    const prompts = given.briefing_prompts ?? [];
    const sections = this.ports.sections
      .sectionsOf(picks, {
        briefing_section_order: given.briefing_section_order ?? null,
      })
      .map((k, index) => {
        const [head, guide] = this.sectionLine(k, prompts);
        return `${index + 1}. ${head} (${k}): ${guide}`;
      })
      .join('\n');
    return (
      `You are the paper's editor, writing the reader's briefing on their ` +
      `news.\n\nCover the stories in these sections, in this order, each ` +
      `under its heading on a line of its own; put each story in the section ` +
      `its CATEGORY names, and in only one section:\n${
        sections
      }\n\nLength: ${LENGTHS[given.briefing_length]}\n` +
      `Style: ${STYLES[given.briefing_style]}\n` +
      `Reply in plain text only: no HTML, no markdown, no preamble, no sign-off.`
    );
  }

  /** The stories as the model reads them, most important first. */
  userPrompt(picks: readonly Choice[], date: string): string {
    return `Today's date: ${date}\n\nStories, most important first:\n\n${picks
      .map(({ candidate: c, category }, index) => {
        const a = c.article;
        return [
          `${index + 1}. TITLE: ${a.title ?? ''}`,
          `FEED: ${a.source || hostOf(a.url)}`,
          `DATE: ${a.published_at || a.edition || ''}`,
          `CATEGORY: ${category}`,
          `READ_STATUS: ${c.read ? 'read' : 'unread'}`,
          `WORD_COUNT: ${wordCount(a)}`,
          `EXCERPT: ${(a.summary || a.body_text || '').slice(0, 300)}`,
          ...(c.matches.length > 0 ? [`MATCHES: ${c.matches.join(', ')}`] : []),
          ...(c.also.length > 0
            ? [`CLUSTER: Also covered by: ${c.also.slice(0, 5).join(', ')}`]
            : []),
        ].join('\n');
      })
      .join('\n\n')}`;
  }

  /** The most tokens the note may take, by how many stories and sections it has. */
  maxTokens(picks: readonly Choice[]): number {
    return Math.min(
      1024 +
        80 * picks.length +
        100 * this.ports.sections.sectionsOf(picks).length,
      4096,
    );
  }

  /** The model a note is written with: the reader's, if it is one we offer. */
  modelFor(choice: string | null | undefined): string {
    return isMember(BRIEFING_MODELS, choice) ? choice : BRIEFING_MODEL;
  }

  /**
   * Ask Workers AI for the note on these picks, trying {@link ATTEMPTS} times
   * with a growing wait between tries. The text is null when there is nothing
   * to cover or the model gives nothing.
   */
  async composeBriefing(
    picks: readonly Choice[],
    prefs: Pick<Preferences, 'briefing_length' | 'briefing_style'> &
      Partial<Writing>,
    date: string,
  ): Promise<Composed> {
    const model = this.modelFor(prefs.briefing_model);
    const started = Date.now();
    const done = (text: string | null, tokens: number | null): Composed => ({
      text,
      model,
      tokens,
      seconds: (Date.now() - started) / 1000,
    });
    if (picks.length === 0) {
      return done(null, null);
    }
    const reply = await this.ask({ model, picks, prefs, date }, 1);
    return done(reply?.text ?? null, reply?.tokens ?? null);
  }

  /** The note's text alone, as {@link ComposerService.composeBriefing} writes it. */
  async writeBriefing(
    picks: readonly Choice[],
    prefs: Pick<Preferences, 'briefing_length' | 'briefing_style'> &
      Partial<Writing>,
    date: string,
  ): Promise<string | null> {
    const composed = await this.composeBriefing(picks, prefs, date);
    return composed.text;
  }

  /**
   * One try at the note, then the next after a wait, up to {@link ATTEMPTS}
   * tries. Undefined when every try failed; a try that answers, with or without
   * text, ends the retries.
   */
  async ask(request: ModelCall, attempt: number): Promise<Reply | undefined> {
    try {
      const { response, usage } = await this.ports.ai().run(request.model, {
        messages: [
          {
            role: 'system',
            content: this.systemPrompt(request.picks, request.prefs),
          },
          {
            role: 'user',
            content: this.userPrompt(request.picks, request.date),
          },
        ],
        max_tokens: this.maxTokens(request.picks),
      });
      const note = typeof response === 'string' ? response.trim() : '';
      const tokens =
        isObject(usage) && typeof usage['total_tokens'] === 'number'
          ? usage['total_tokens']
          : null;
      return { text: note ? note.slice(0, MAX_BRIEFING) : null, tokens };
    } catch (error) {
      logWarn({
        event: 'briefing.failed',
        attempt,
        error: error instanceof Error ? error.message : String(error),
      });
      if (attempt >= ATTEMPTS) {
        return undefined;
      }
      await (this.ports.wait ?? pause)(BACKOFF * attempt);
      return this.ask(request, attempt + 1);
    }
  }
}

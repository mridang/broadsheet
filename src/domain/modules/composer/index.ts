/**
 * @packageDocumentation
 *
 * Writing a reader's briefing from the stories it covers. The prompts say which
 * sections the note has, how long it runs and in what style; the model is the
 * one the reader chose, or the paper's default. The note is asked for again
 * after a failure, waiting longer each time, and is kept to a fixed length.
 *
 * The AI call goes through a port, so this module never reads the Workers
 * binding itself. The section rules come in through a port as well.
 *
 * @example
 * ```ts
 * const composer = new ComposerService({
 *   ai: () => env.AI,
 *   sections: new SectionsService(),
 * });
 * const text = await composer.writeBriefing(picks, preferences, '2026-11-01');
 * ```
 */

export {
  BRIEFING_MODEL,
  BRIEFING_MODELS,
} from '@/domain/modules/composer/model';
export type { Composed, Writing } from '@/domain/modules/composer/model';
export type {
  ComposerPorts,
  ComposerSections,
} from '@/domain/modules/composer/ports';
export { ComposerService } from '@/domain/modules/composer/service';

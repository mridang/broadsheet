/**
 * @packageDocumentation
 *
 * Answers the archive assistant's tool calls as one person. Every story the
 * assistant is shown is remembered by id, so the answer can cite only those; an
 * unknown tool or a bad argument is answered with a sentence the model can read,
 * never thrown. The reads go through the ports, so each tool sees only the
 * person's followed sources, saves and reads, and each story is set out through
 * the block writer the ports hand in.
 */

import { DAY, MAX_RESULTS, STORY_LENGTH } from '@/domain/modules/tools/model';
import type { ToolCall } from '@/domain/modules/tools/model';
import type { ToolsPassage, ToolsPorts } from '@/domain/modules/tools/ports';

/** A string argument, or undefined. */
function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** A whole-number argument clamped to 1..`max`, or `fallback`. */
function count(value: unknown, fallback: number, max: number): number {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n)
    ? Math.min(Math.max(n, 1), max)
    : fallback;
}

/** A day argument, or undefined when it is not YYYY-MM-DD. */
function day(value: unknown): string | undefined {
  const s = asString(value);
  return s && DAY.test(s) ? s : undefined;
}

/**
 * The stories `seen` plus `entries`: the later entry wins for an id that is
 * already there, and the id keeps its first place.
 */
function seenWith(
  seen: ReadonlyMap<number, string | null>,
  entries: readonly (readonly [number, string | null])[],
): ReadonlyMap<number, string | null> {
  return new Map([...seen, ...entries]);
}

/** The archive assistant's tools, answering calls as one person. */
export class ToolsService {
  /** Every story handed to the model so far, by id, with its title. */
  seen: ReadonlyMap<number, string | null> = new Map();

  /**
   * @param ports - the reads and annotations the tools use
   * @param uid - the person the tools run for
   */
  constructor(
    readonly ports: ToolsPorts,
    readonly uid: number,
  ) {}

  /**
   * Notes stories as shown, and sets them out for the model.
   *
   * @returns the stories as story elements, or a line saying none matched
   */
  show(passages: readonly ToolsPassage[]): string {
    this.seen = seenWith(
      this.seen,
      passages.map((passage): [number, string | null] => [
        passage.id,
        passage.title,
      ]),
    );
    return passages.length > 0
      ? passages
          .map((passage) => this.ports.blocks.passage(passage))
          .join('\n\n')
      : 'No stories found.';
  }

  /** Answers one call; an unknown tool or a bad argument is told so, never thrown. */
  async run(call: ToolCall): Promise<string> {
    const args = call.arguments;
    const { reads, reading, blocks } = this.ports;
    switch (call.name) {
      case 'search_stories': {
        const query = asString(args['query']);
        if (!query) {
          return 'search_stories needs a query.';
        }
        return this.show(
          await reads.retrievePassages(this.uid, query, {
            since: day(args['since']),
            until: day(args['until']),
            source: asString(args['source']),
            limit: count(args['limit'], 8, MAX_RESULTS),
          }),
        );
      }
      case 'search_saved_stories': {
        return this.show(
          await reads.savedPassages(this.uid, {
            query: asString(args['query']),
            tag: asString(args['tag']),
            limit: count(args['limit'], 10, MAX_RESULTS),
          }),
        );
      }
      case 'saved_summary': {
        const summary = await reads.savedSummary(this.uid);
        this.seen = seenWith(
          this.seen,
          summary.recent.map((r): [number, string | null] => [r.id, r.title]),
        );
        return JSON.stringify(summary);
      }
      case 'search_shared_stories': {
        return this.show(
          await reads.sharedPassages({
            query: asString(args['query']),
            limit: count(args['limit'], 10, MAX_RESULTS),
          }),
        );
      }
      case 'recent_reads': {
        return this.show(
          await reads.recentReadPassages(
            this.uid,
            count(args['days'], 7, 90),
            count(args['limit'], 10, MAX_RESULTS),
          ),
        );
      }
      case 'get_story': {
        const id = count(args['id'], 0, Number.MAX_SAFE_INTEGER);
        const article = id
          ? await reads.reachableArticle(this.uid, id)
          : undefined;
        if (!article) {
          return `No story with id ${String(args['id'])}.`;
        }
        this.seen = seenWith(this.seen, [[article.id, article.title]]);
        const annotation = await reading.saveAnnotation(this.uid, article.id);
        const annotationLine = annotation ? `\n${annotation}` : '';
        return blocks.story(
          `id="${article.id}"`,
          `${article.title ?? ''} (${article.source ?? ''})\n${article.summary ?? ''}\n${(article.body_text ?? '').slice(0, STORY_LENGTH)}${annotationLine}`,
        );
      }
      case 'archive_summary': {
        return JSON.stringify(await reads.archiveSummary(this.uid));
      }
      default: {
        return `There is no tool called ${call.name}.`;
      }
    }
  }
}

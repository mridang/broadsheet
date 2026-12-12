/**
 * @packageDocumentation
 *
 * Article embeddings, kept in Vectorize. Each article is embedded once, with
 * Workers AI, from its title and the start of its summary, and its vector is
 * stored under its id, so a later run reads the vector back instead of paying
 * for the model again. Requests go out in batches, because the model and the
 * index both take a bounded number of ids or texts at a time.
 */

import {
  EMBEDDING_MODEL,
  EMBED_BATCH,
  LOOKUP_BATCH,
} from '@/domain/modules/embeddings/model';
import type { Embeddable } from '@/domain/modules/embeddings/model';
import type { EmbeddingAi } from '@/domain/modules/embeddings/ports';

/** Reads and writes the article vectors that clustering compares. */
export class EmbeddingsService {
  /**
   * What an article is embedded from: its title and the start of its summary,
   * trimmed. The model reads only these, so a long summary costs nothing extra.
   */
  embeddingText(a: Embeddable): string {
    return `${a.title ?? ''}\n${(a.summary ?? '').slice(0, 400)}`.trim();
  }

  /** Cut `list` into runs of at most `size`. */
  batches<T>(list: readonly T[], size: number): T[][] {
    return Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
      list.slice(index * size, (index + 1) * size),
    );
  }

  /**
   * The vectors Vectorize already holds for these articles, by id. Ids are
   * looked up a batch at a time, so a long window makes several calls.
   */
  async storedVectors(
    index: VectorizeIndex,
    ids: readonly number[],
  ): Promise<Map<number, number[]>> {
    return this.batches(ids, LOOKUP_BATCH).reduce(async (previous, part) => {
      const found = await previous;

      const rows = await index.getByIds(part.map(String));
      return new Map(
        [
          [...found],
          rows.map((v): [number, number[]] => [Number(v.id), [...v.values]]),
        ].flat(),
      );
    }, Promise.resolve(new Map<number, number[]>()));
  }

  /**
   * Embed articles with Workers AI and store their vectors in Vectorize, tagged
   * with the edition they came from. Returns the vectors of the articles the
   * model embedded; an article the model gave no vector for is left out.
   */
  async embedAll(
    ai: EmbeddingAi,
    index: VectorizeIndex,
    articles: readonly Embeddable[],
    edition: string,
  ): Promise<Map<number, number[]>> {
    return this.batches(articles, EMBED_BATCH).reduce(
      async (previous, part) => {
        const made = await previous;
        const out = await ai.run(EMBEDDING_MODEL, {
          text: part.map((a) => this.embeddingText(a)),
        });
        const data = 'data' in out ? (out.data ?? []) : [];
        const vectors = part.flatMap((a, index2) => {
          const values = data[index2];
          return values ? [{ a, values }] : [];
        });
        if (vectors.length === 0) {
          return made;
        }
        await index.upsert(
          vectors.map(({ a, values }) => ({
            id: String(a.id),
            values,
            metadata: { edition, source_id: a.source_id },
          })),
        );
        return new Map(
          [
            [...made],
            vectors.map(({ a, values }): [number, number[]] => [a.id, values]),
          ].flat(),
        );
      },
      Promise.resolve(new Map<number, number[]>()),
    );
  }

  /**
   * The vector of every article in the window: the ones Vectorize holds, and
   * the ones embedded now. `embedded` counts only the second kind, so the
   * caller can report how much work the run did.
   */
  async vectorsFor(
    ai: EmbeddingAi,
    index: VectorizeIndex,
    articles: readonly Embeddable[],
    edition: string,
  ): Promise<{ vectors: Map<number, number[]>; embedded: number }> {
    const stored = await this.storedVectors(
      index,
      articles.map((a) => a.id),
    );
    const fresh = articles.filter((a) => !stored.has(a.id));
    const vectors = new Map(
      [
        [...stored],
        [...(await this.embedAll(ai, index, fresh, edition))],
      ].flat(),
    );
    return { vectors, embedded: fresh.length };
  }
}

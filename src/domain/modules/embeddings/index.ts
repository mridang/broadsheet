/**
 * @packageDocumentation
 *
 * Article embeddings. Each article is embedded once, with Workers AI, from its
 * title and the start of its summary, and the vector is kept in Vectorize under
 * the article's id, so a later run reads it back instead of paying for the
 * model again. The module owns no table. The workflow that clusters an edition
 * asks it for the vectors of a window and hands them to the clustering module.
 *
 * @example
 * ```ts
 * const embeddings = new EmbeddingsService();
 * const { vectors, embedded } = await embeddings.vectorsFor(
 *   env.AI,
 *   env.VECTORIZE,
 *   articles,
 *   '2026-11-01',
 * );
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  EMBEDDING_MODEL,
  EMBED_BATCH,
  LOOKUP_BATCH,
} from '@/domain/modules/embeddings/model';
export type { Embeddable } from '@/domain/modules/embeddings/model';
export type {
  EmbeddingAi,
  EmbeddingsPorts,
} from '@/domain/modules/embeddings/ports';
export { EmbeddingsService } from '@/domain/modules/embeddings/service';

/**
 * @packageDocumentation
 *
 * The figures and the shape behind article embeddings. An article is embedded
 * with one fixed model, and the model and the index both take a bounded number
 * of texts or ids per request, so the batch sizes live here, next to the model
 * they were chosen for.
 */

/** The Workers AI model articles are embedded with (768 dimensions). */
export const EMBEDDING_MODEL = '@cf/baai/bge-base-en-v1.5';

/** Texts per embedding request. */
export const EMBED_BATCH = 100;

/** Ids per Vectorize lookup. */
export const LOOKUP_BATCH = 20;

/**
 * An article as it is embedded: the title and summary the model reads, and the
 * ids the vector is stored and tagged under. A caller's richer article rows fit
 * it as they are.
 */
export interface Embeddable {
  readonly id: number;
  readonly source_id: number;
  readonly title: string | null;
  readonly summary: string | null;
}

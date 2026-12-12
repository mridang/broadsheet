/**
 * @packageDocumentation
 *
 * What the embeddings module needs from outside itself. The model and the index
 * are Cloudflare bindings that only exist per request, so they are not
 * constructor ports: the caller hands them to each method, typed as {@link EmbeddingAi} and Vectorize's `VectorizeIndex`. The module owns no table and reads no other module.
 */

/** The Workers AI binding that turns text into vectors. */
export type EmbeddingAi = CloudflareEnv['AI'];

/** What the embeddings module is built from: nothing yet. */
export type EmbeddingsPorts = Readonly<Record<string, never>>;

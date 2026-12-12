/**
 * @packageDocumentation
 *
 * The limit on a spoken question: the largest recording accepted, in bytes. The
 * error an AI call throws lives in `shapes.ts`, because every module that asks
 * the model throws the same one and the reader's page catches it.
 */

/** Largest recording accepted for a spoken question, in bytes. */
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

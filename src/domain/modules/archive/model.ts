/**
 * @packageDocumentation
 *
 * The limits on what the model is shown of a person's stories. A story's text
 * is cut to a fixed length before it goes into a prompt, so one long article
 * cannot crowd out the question.
 */

/** Characters of an article's text sent with a question about it. */
export const ARTICLE_CONTEXT = 12_000;

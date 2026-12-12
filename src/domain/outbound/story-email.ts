/**
 * @packageDocumentation
 *
 * The email for one story, as plain text and HTML: the sender's note, the
 * headline, where the story is from, its summary and kept text, and the link.
 * It is pure text building, kept apart from the API and the services so that
 * the notification workflows can email a story without importing either.
 */

import { SITE_TITLE } from '@/domain/modules/brand';
import { AtomService } from '@/domain/modules/atom';
import type { Article } from '@/domain/modules/articles';

/** The most of a story's text an email carries. */
const MAX_BODY = 20_000;

/** The parts of a story an email shows. */
export type EmailedStory = Pick<
  Article,
  'title' | 'url' | 'summary' | 'source'
> &
  Partial<Pick<Article, 'body_text'>>;

/** Who is sending, and what they add. */
export interface StoryEmailOptions {
  readonly sender?: string;
  readonly comment?: string;
}

/**
 * The email for one story, as plain text and HTML: the sender's note, the
 * headline, where it is from, its summary and kept text, and the link.
 */
export function storyEmail(
  article: EmailedStory,
  options: StoryEmailOptions = {},
) {
  const atom = new AtomService();
  const title = article.title || article.url;
  const body = (article.body_text ?? '').slice(0, MAX_BODY);
  const paragraphs = [
    options.comment && options.sender
      ? `${options.sender} wrote: ${options.comment}`
      : (options.comment ?? ''),
    title,
    article.source ? `From ${article.source}` : '',
    article.summary ?? '',
    ...body.split('\n\n'),
    article.url,
    options.sender
      ? `Sent by ${options.sender} from ${SITE_TITLE}.`
      : `Sent from ${SITE_TITLE}.`,
  ].filter((line) => line.trim());
  const paragraphHtml = (p: string): string => {
    if (p === article.url) {
      return `<p><a href="${atom.escapeXml(p)}">${atom.escapeXml(p)}</a></p>`;
    }
    if (p === title) {
      return `<h1>${atom.escapeXml(p)}</h1>`;
    }
    return `<p>${atom.escapeXml(p)}</p>`;
  };
  const html = [
    '<!doctype html><html><body>',
    ...paragraphs.map((p) => paragraphHtml(p)),
    '</body></html>',
  ].join('\n');
  return {
    subject: title.replaceAll(/\s+/gu, ' '),
    text: paragraphs.join('\n\n'),
    html,
  };
}

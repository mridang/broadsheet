/**
 * @packageDocumentation
 *
 * What the prompts module works with: the model that judges a story, how many
 * stories a prompt is asked about at once, how much of a story the model reads,
 * the instruction it is given, and the shape of a prompt classifier's pending
 * stories. Each shape is the smallest one this module reads, so a row of the
 * owning subject fits without the module importing that subject.
 */

/** The model that judges stories against a prompt. */
export const PROMPT_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

/** The most stories one prompt is asked about in one run. */
export const PROMPT_BATCH = 50;

/** How much of a story's summary the model reads. */
export const SUMMARY_CHARS = 600;

/**
 * What the model is told before each story. The model answers with one word,
 * so the reply can be read without parsing a sentence.
 */
export const SYSTEM =
  'You sort news stories for a reader. Given what the reader asked for and one story, answer with the single word yes when the story matches it, otherwise no.';

/** The part of a story the model reads: its title and its summary. */
export interface StoryText {
  /** The headline, or null when the story has none. */
  readonly title: string | null;
  /** The summary, or null when the story has none. */
  readonly summary: string | null;
}

/**
 * A story still to be judged against a prompt: its id, the source it came from
 * so its feed can be matched to the classifier's scope, and the text the model
 * reads.
 */
export interface PendingStory extends StoryText {
  /** The story's id, which its answer is kept under. */
  readonly id: number;
  /** The source the story was fetched from. */
  readonly source_id: number;
}

/**
 * The part of a prompt classifier this module reads: what the reader asked for,
 * and where the classifier is scoped. A scope left null covers every feed.
 */
export interface PromptClassifier {
  /** The classifier's id, which its answers are kept under. */
  readonly id: number;
  /** What the reader asked for, in their own words. */
  readonly value: string;
  /** Only the stories of this feed, or null for no feed scope. */
  readonly scope_feed_id: number | null;
  /** Only the stories of this section's feeds, or null for no section scope. */
  readonly scope_section_id: number | null;
}

/**
 * One prompt classifier with the stories of an edition it has not been asked
 * about yet.
 */
export interface PendingPrompt {
  /** The prompt classifier, whose `value` is what the reader asked for. */
  readonly classifier: PromptClassifier;
  /** The stories still to judge against it, oldest first. */
  readonly stories: PendingStory[];
}

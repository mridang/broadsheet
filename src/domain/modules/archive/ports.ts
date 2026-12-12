/**
 * @packageDocumentation
 *
 * What the archive module needs from outside itself. The prompts and the cited
 * ids are built from values the caller already holds, so the module calls no
 * service and reads no table, and {@link ArchivePorts} is empty. The three row
 * shapes below come from other subjects: an article as a question reads it, a
 * conversation turn as the archive assistant keeps it, and a prompt message as
 * the inference module sends it. Each is declared here with the fields this
 * module reads, and the caller's values fit them structurally.
 */

/** The things the archive module asks of the rest of the app: none. */
export type ArchivePorts = Readonly<Record<string, never>>;

/** An article as a question about it reads it: its headline, summary and text. */
export interface ArchiveArticle {
  /** The headline, or null when there is none. */
  readonly title: string | null;
  /** The feed's summary, or null when there is none. */
  readonly summary: string | null;
  /** The article's text, or null when its page was not fetched. */
  readonly body_text: string | null;
}

/** One turn of an archive conversation as the prompt reads it. */
export interface ArchiveTurn {
  /** Who wrote the turn. */
  readonly role: 'user' | 'assistant';
  /** The text of the turn. */
  readonly content: string;
}

/** Who wrote one message of a prompt: the same roles the inference module takes. */
export type ArchiveRole = 'system' | 'user' | 'assistant' | 'tool';

/** One message of a prompt the model is sent. It is the shape the inference module takes. */
export interface ArchivePromptMessage {
  /** Who wrote the message. */
  readonly role: ArchiveRole;
  /** The text of the message. */
  readonly content: string;
  /** The tool the message answers, when `role` is `tool`. */
  readonly name?: string;
}

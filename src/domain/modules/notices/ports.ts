/**
 * @packageDocumentation
 *
 * What the notices module needs from outside itself: the name of the app and
 * the address it is served from, which the wording and the links are built
 * from. They are handed in, so the module never reads the app's brand itself.
 */

/** The identity of the app that writes the notices. */
export interface NoticesPorts {
  /** The name of the app, as the notice's heading. */
  readonly name: string;
  /** The public address of the app, with no trailing slash. */
  readonly url: string;
}

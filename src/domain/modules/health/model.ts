/**
 * @packageDocumentation
 *
 * What the app's own health check answers. It is only the part the app adds
 * on top of the health route: whether the Worker is up and the database is
 * bound are reported by the route itself, so this shape carries just the
 * app's verdict and whatever extra facts it wants to show.
 */

/** The outcome of the app's own check. */
export interface AppHealth {
  /** Whether the app is healthy; false turns the answer into a 503. */
  readonly ok: boolean;
  /** Extra fields for the body of the answer. */
  readonly details: Readonly<Record<string, unknown>>;
}

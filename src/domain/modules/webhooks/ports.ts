/**
 * @packageDocumentation
 *
 * What the webhooks module needs from outside itself. It needs nothing: a hook is
 * one row that belongs to one person, so the module reads and writes its own
 * table and asks no other subject for anything. Sending the deliveries is the
 * caller's job.
 */

/** The things the webhooks module asks of the rest of the app: none. */
export type WebhooksPorts = Readonly<Record<string, never>>;

/**
 * @packageDocumentation
 *
 * What the notifications module needs from outside itself. It needs nothing
 * yet: it reads and writes only its own records and asks no other subject for
 * anything. A port is added here, and satisfied in `services.ts`, the first
 * time it has to.
 */

/** The things the notifications module asks of the rest of the app: none yet. */
export type NotificationsPorts = Readonly<Record<string, never>>;

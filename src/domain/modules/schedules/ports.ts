/**
 * @packageDocumentation
 *
 * What the schedules module needs from outside itself. It needs nothing: a
 * schedule is computed from a reader's preferences and a moment in time, so
 * the module reads no table and asks no other subject for anything.
 */

/** The things the schedules module asks of the rest of the app: none. */
export type SchedulesPorts = Readonly<Record<string, never>>;

/**
 * @packageDocumentation
 *
 * The SQL condition for a subscription that is in the paper, kept apart from
 * the repository so the notification code can use it without importing it.
 */

import { sql } from 'drizzle-orm';
import { subscriptions } from '@/domain/db/schema';

/**
 * The SQL condition that a subscription is in the paper: not muted, or muted
 * for a time that has run out.
 */
export const notMuted = sql`(${subscriptions.muted} = 0 or (${subscriptions.muted_until} is not null and ${subscriptions.muted_until} <= datetime('now')))`;

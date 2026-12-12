/**
 * @packageDocumentation
 *
 * The row shapes of tables that more than one module names but only one module
 * owns. A module that shows part of another module's row takes the shape from
 * here, so it never imports the other module's schema. This file is type-only
 * and holds no code, so it is safe in the browser bundle.
 */

import type { articles } from '@/domain/db/schema';

/** A row of the articles table as the database returns it, body text included. */
export type ArticleRow = typeof articles.$inferSelect;

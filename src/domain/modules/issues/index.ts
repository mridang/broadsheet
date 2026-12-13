/**
 * @packageDocumentation
 *
 * Issues: the paper stored for a person's day, laid out once and kept so it can be
 * read again. The module owns the `issues` table; a custom edition's paper is kept
 * by the editions module in its own table. Laying the paper out is the work of the
 * workflow code.
 *
 * @example
 * ```ts
 * const issues = new IssuesService(new IssuesRepository(db));
 * await issues.saveIssue(userId, '2026-12-13', layout, briefing);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own table, and it
 * calls no other module, so `ports.ts` declares no interface.
 */

export { IssuesRepository } from '@/domain/modules/issues/repository';
export { IssuesService } from '@/domain/modules/issues/service';
export type { IssuesPorts } from '@/domain/modules/issues/ports';
export type { IssueListing, StoredIssue } from '@/domain/modules/issues/model';

/**
 * @packageDocumentation
 *
 * Identity: who a person is. It keeps the signed-in people, created or
 * refreshed from their Google profile, and the session epoch that lets someone
 * sign out everywhere at once. It owns the `users` table. Cookies and tokens
 * are handled by the sign-in service, which asks this module only for people
 * and epochs.
 *
 * @example
 * ```ts
 * const identity = new IdentityService(new IdentityRepository(db));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { IdentityRepository } from '@/domain/modules/identity/repository';
export { IdentityService } from '@/domain/modules/identity/service';
export type { IdentityPorts } from '@/domain/modules/identity/ports';
export type { User, Profile } from '@/domain/modules/identity/model';

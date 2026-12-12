/**
 * @packageDocumentation
 *
 * The identity module.
 *
 * @example
 * ```ts
 * const identity = new IdentityService(new IdentityRepository(db));
 * ```
 */

export { IdentityRepository } from '@/domain/modules/identity/repository';
export { IdentityService } from '@/domain/modules/identity/service';
export type { IdentityPorts } from '@/domain/modules/identity/ports';
export type { User, Profile } from '@/domain/modules/identity/model';

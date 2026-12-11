/**
 * @packageDocumentation
 *
 * Sign-in, sessions and the OAuth server, for the rest of the app.
 */

export { AuthService } from './service';
export type { AuthDependencies } from './service';
export { MCP_RESOURCE } from './better-auth';
export type { AuthConfig } from './better-auth';
export { SameOriginPolicy } from './guards/same-origin';
export type { User, UserRepository } from './repository';

/**
 * @packageDocumentation
 *
 * `/.well-known/oauth-authorization-server` (RFC 8414), the address clients
 * registered before Better Auth. The document is the one served under
 * `/api/auth`, so the endpoints it lists answer.
 */
export { GET, OPTIONS } from './api/auth/route';

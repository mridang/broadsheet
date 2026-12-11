/**
 * @packageDocumentation
 *
 * The MCP endpoint of this app: which origins may call it, how a bearer token
 * is checked (Better Auth's MCP guard), who the caller is, the rate limits, and
 * the protocol server built for each caller. The routing is the shared
 * `McpEndpoint` in `lib/mcp`; this service supplies this app's parts.
 */

import { requireMcpAuth } from '@better-auth/mcp';

import { MCP_RESOURCE } from '@/domain/auth/better-auth';
import { OriginPolicy, McpEndpoint } from '@/lib/mcp';
import { errorContext } from '@/utils/tracing';
import { errorMessage, logError } from '@/utils/log';
import { services } from '@/domain/services';
import { SCOPE_READ } from './app';
import {
  MAX_BODY_BYTES,
  checkRateLimits,
  liveRateLimitDeps,
} from './request-limits';
import { McpServerFactory } from './server';
import { callToolOrExplain } from './tool-calls';
import { extraOrigins } from './env';
import type { Token } from '@/lib/mcp';
import type { AuthService } from '@/domain/auth/service';
import type { User } from '@/domain/repository';

/** Hosts of the assistants that connect to the endpoint, which may call it from a browser. */
const ASSISTANT_HOSTS: readonly string[] = [
  'claude.ai',
  'claude.com',
  'chatgpt.com',
  'chat.openai.com',
  'openai.com',
  'anthropic.com',
];

/** What the MCP service is built from. */
export interface McpDependencies {
  readonly auth: AuthService;
}

/** Answers MCP requests for one origin. */
export class McpService {
  readonly #auth: AuthService;
  readonly #endpoint: (origin: string) => McpEndpoint<Readonly<User>>;

  /**
   * Make the service.
   *
   * @param deps - what it is built from
   */
  public constructor(deps: McpDependencies) {
    this.#auth = deps.auth;
    const servers = new McpServerFactory(callToolOrExplain);
    this.#endpoint = (origin) =>
      new McpEndpoint<Readonly<User>>({
        origins: new OriginPolicy(ASSISTANT_HOSTS, extraOrigins),
        self: () => origin,
        guard: async (request, next) =>
          requireMcpAuth(
            deps.auth.instance,
            async (verified, claims) => next(verified, tokenOf(claims)),
            { resource: MCP_RESOURCE, challengeScopes: [SCOPE_READ] },
          )(request),
        caller: async (token) => callerOf(deps, token),
        server: (person) => servers.create(person),
        limit: async (person, body) =>
          checkRateLimits(person, body, liveRateLimitDeps()),
        maxBodyBytes: MAX_BODY_BYTES,
        logs: {
          protocol: (error) =>
            logError({ event: 'mcp.error', error: errorMessage(error) }),
          guard: (error) =>
            logError({
              event: 'mcp.bearer_check_failed',
              error: errorMessage(error),
            }),
        },
      });
  }

  /**
   * Answer one request to the endpoint.
   *
   * @param request - the request
   * @param origin - the app's public origin
   * @returns the response
   */
  public async respond(request: Request, origin: string): Promise<Response> {
    // Any method but POST and OPTIONS is refused as 405, but only once the
    // token is checked: a caller without a valid token is challenged first.
    if (request.method !== 'POST' && request.method !== 'OPTIONS') {
      const refusal = await this.#unverifiedRefusal(request);
      if (refusal !== undefined) {
        return refusal;
      }
    }
    return this.#endpoint(origin).respond(request);
  }

  /**
   * The bearer challenge for a request whose token does not check out, or
   * `undefined` when it does.
   *
   * @param request - the request
   * @returns the 401 or 403 answer, or `undefined` for a verified token
   */
  async #unverifiedRefusal(request: Request): Promise<Response | undefined> {
    const verified = new Response(null, { status: 204 });
    const answer = await requireMcpAuth(
      this.#auth.instance,
      async () => verified,
      { resource: MCP_RESOURCE, challengeScopes: [SCOPE_READ] },
    )(request);
    return answer === verified ? undefined : answer;
  }
}

/** The token a verified bearer carries, from its claims. */
function tokenOf(claims: {
  readonly sub?: string;
  readonly exp?: number;
  readonly [name: string]: unknown;
}): Token {
  return {
    subject: claims.sub ?? '',
    clientId: typeof claims['azp'] === 'string' ? claims['azp'] : '',
    scopes:
      typeof claims['scope'] === 'string' ? claims['scope'].split(' ') : [],
    ...(claims.exp ? { expiresAt: claims.exp } : {}),
  };
}

/** The person a token was issued to, or undefined when they are no longer here. */
async function callerOf(
  deps: McpDependencies,
  token: Token,
): Promise<Readonly<User> | undefined> {
  if (token.subject === '') {
    return undefined;
  }
  const caller = await deps.auth.appUserOf(token.subject);
  if (caller) {
    await errorContext.set({
      'user.id': caller.id,
      'auth.method': 'mcp',
      'auth.client_id': token.clientId,
    });
  }
  return caller;
}

const built = new WeakMap<AuthService, McpService>();

/**
 * The MCP endpoint for the current services. Built here rather than in
 * `services()`, because the tools it reaches load the same modules that
 * `services()` does, and that cycle leaves the tool registry unreadable.
 *
 * @returns the endpoint
 */
export function mcpService(): McpService {
  const { auth } = services();
  const existing = built.get(auth);
  if (existing) {
    return existing;
  }
  const made = new McpService({ auth });
  built.set(auth, made);
  return made;
}

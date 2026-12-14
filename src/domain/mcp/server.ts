/**
 * @packageDocumentation
 *
 * The MCP server of this app, built per caller with the SDK's `McpServer`: the
 * tools, resources and prompts the app offers, each one checked against the
 * caller's scopes. The protocol itself (JSON-RPC, versions, errors) is the
 * SDK's, served by the shared `McpEndpoint` in `lib/mcp`.
 */

import {
  McpServer,
  ResourceTemplate,
  fromJsonSchema,
  requireScopes,
} from '@modelcontextprotocol/server';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/server/validators/cf-worker';
import { z } from 'zod';

import { SCOPE_READ } from './app';
import { PROMPTS } from './prompts';
import { RESOURCES } from './resources';
import { INSTRUCTIONS, SERVER_INFO } from './server-info';
import { TOOLS } from './tool-definitions';
import { callToolOrExplain } from './tool-calls';
import { toolContext } from './tool-context';
import type { ListResourcesCallback } from '@modelcontextprotocol/server';
import type { User } from '@/domain/modules/identity';

/** The scope challenge for a set of scopes; none when the tool names no scope. */
function scopeChallengeOf(scopes: readonly string[]) {
  const [first, ...rest] = scopes;
  return first === undefined
    ? {}
    : { scopeChallenge: requireScopes(first, ...rest) };
}

/** Runs one tool for a caller: the tool call's own result. */
/** The SDK requires the list callback to be given, even when a template has none. */
const unlisted = (): ListResourcesCallback | undefined => undefined;

export type ToolRunner = typeof callToolOrExplain;

/** The MCP server for a caller. */
export class McpServerFactory {
  readonly #runTool: ToolRunner;
  readonly #validator = new CfWorkerJsonSchemaValidator();

  /**
   * Make the factory.
   *
   * @param runTool - runs a tool call for a caller
   */
  public constructor(runTool: ToolRunner = callToolOrExplain) {
    this.#runTool = runTool;
  }

  /**
   * The server for one caller, with every tool, resource and prompt registered.
   *
   * @param user - the caller
   * @returns the server
   */
  public create(user: Readonly<User>): McpServer {
    const server = new McpServer(
      {
        ...SERVER_INFO,
        icons: SERVER_INFO.icons.map((icon) => ({
          ...icon,
          sizes: [...icon.sizes],
        })),
      },
      {
        instructions: INSTRUCTIONS,
        jsonSchemaValidator: this.#validator,
      },
    );
    TOOLS.map((tool) =>
      server.registerTool(
        tool.name,
        {
          title: tool.title,
          description: tool.description,
          inputSchema: fromJsonSchema(tool.inputSchema, this.#validator),
          ...(tool.outputSchema
            ? {
                outputSchema: fromJsonSchema(
                  tool.outputSchema,
                  this.#validator,
                ),
              }
            : {}),
          annotations: tool.annotations,
          ...scopeChallengeOf(
            tool.securitySchemes.flatMap((scheme) => [...scheme.scopes]),
          ),
          _meta: { ...tool._meta, securitySchemes: tool.securitySchemes },
        },
        async (args) => {
          const result = await this.#runTool(user, {
            name: tool.name,
            arguments: args,
          });
          return {
            content: result.content.map((block) => ({ ...block })),
            ...(result.structuredContent
              ? { structuredContent: { ...result.structuredContent } }
              : {}),
            ...(result._meta ? { _meta: { ...result._meta } } : {}),
            ...(result.isError ? { isError: true } : {}),
          };
        },
      ),
    );
    RESOURCES.map((resource) => {
      const read = async (
        params: Readonly<Record<string, string>>,
        uri: string,
      ) => ({
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(
              await resource.read(params, toolContext(user)),
            ),
          },
        ],
      });
      const options = {
        description: resource.description,
        mimeType: 'application/json',
        scopeChallenge: requireScopes(SCOPE_READ),
      };
      if (resource.uri) {
        const uri = resource.uri;
        return server.registerResource(resource.name, uri, options, async () =>
          read({}, uri),
        );
      } else if (resource.uriTemplate && resource.match) {
        const match = resource.match;
        return server.registerResource(
          resource.name,
          new ResourceTemplate(resource.uriTemplate, { list: unlisted() }),
          options,
          async (uri) => read(match(uri.href) ?? {}, uri.href),
        );
      } else {
        // a resource with no template is not registered
        return null;
      }
    });
    PROMPTS.map((prompt) =>
      server.registerPrompt(
        prompt.name,
        {
          title: prompt.title,
          description: prompt.description,
          argsSchema: z.object(
            Object.fromEntries(
              prompt.arguments.map((argument) => [
                argument.name,
                argument.required
                  ? z.string().trim().min(1).describe(argument.description)
                  : z.string().optional().describe(argument.description),
              ]),
            ),
          ),
          scopeChallenge: requireScopes(SCOPE_READ),
        },
        (args) => ({
          description: prompt.description,
          messages: [
            {
              role: 'user' as const,
              content: {
                type: 'text' as const,
                text: prompt.render(
                  Object.fromEntries(
                    Object.entries(args).flatMap(([key, value]) =>
                      typeof value === 'string' ? [[key, value]] : [],
                    ),
                  ),
                ),
              },
            },
          ],
        }),
      ),
    );
    return server;
  }
}

import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { compareText } from '@/domain/intl';
import { INSTRUCTIONS, SERVER_INFO } from '@/domain/mcp/server-info';
import { McpServerFactory } from '@/domain/mcp/server';
import { TOOLS } from '@/domain/mcp/tool-definitions';
import { TOOL_REGISTRY } from '@/domain/mcp/tools';
import { SESSION_SECRET } from '../auth/auth-test-kit';
import { installCloudflareContext, sqliteD1 } from '../../helpers/db/sqlite-d1';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { fixtureUser } from '../fixtures';

const user = fixtureUser({ id: 1 });
let restore: () => void;

beforeEach(() => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, {
    SESSION_SECRET,
    GOOGLE_OAUTH_CLIENT_ID: 'client-id',
    GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
  });
});

afterEach(() => restore());

/** A reply from the server: its `result`, or its `error`. */
type Reply = {
  readonly result?: unknown;
  readonly error?: { readonly code: number };
};

/**
 * A connected session with the app's MCP server for `user`, over the SDK's
 * in-memory transport. `call` sends one request and resolves with its reply;
 * a notification gets no reply.
 */
async function connect() {
  const [client, server] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  let nextId = 1;
  client.onmessage = (message) => {
    const id = (message as { id?: number }).id;
    if (id !== undefined) {
      waiting.get(id)?.(message as Reply);
    }
  };
  await new McpServerFactory().create(user).connect(server);
  await client.start();
  const call = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Reply>((resolve) => {
      const id = nextId++;
      waiting.set(id, resolve);
      void client.send({ jsonrpc: '2.0', id, method, params } as never);
    });
  const initialized = await call('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  });
  await client.send({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  } as never);
  return { call, initialized };
}

/** The `result` of a reply, for a reply that has one. */
const resultOf = async (
  session: Awaited<ReturnType<typeof connect>>,
  method: string,
  params: Record<string, unknown> = {},
): Promise<Record<string, unknown>> => {
  const reply = await session.call(method, params);
  return z
    .looseObject({ result: z.record(z.string(), z.unknown()) })
    .parse(reply).result;
};

describe('the handshake', () => {
  it('speaks the revision the client asked for, and says who it is', async () => {
    const { initialized } = await connect();
    expect(initialized.result).toMatchObject({
      protocolVersion: '2025-06-18',
      serverInfo: SERVER_INFO,
      instructions: INSTRUCTIONS,
    });
  });

  it('answers ping with nothing to say', async () => {
    const session = await connect();
    expect(await resultOf(session, 'ping')).toEqual({});
  });

  it('refuses a method it does not know', async () => {
    const session = await connect();
    expect(await session.call('does/not/exist')).toMatchObject({
      error: { code: -32_601 },
    });
  });
});

describe('tools/list', () => {
  it('advertises every registered tool, and nothing else', async () => {
    const session = await connect();
    const listed = z
      .array(z.looseObject({ name: z.string() }))
      .parse((await resultOf(session, 'tools/list'))['tools'])
      .map((tool) => tool.name);
    expect(listed.toSorted(compareText)).toEqual(
      [...TOOL_REGISTRY.names].toSorted(compareText),
    );
  });

  it('gives each tool a title, a description and an object schema', () => {
    expect(
      TOOLS.filter(
        (tool) =>
          !tool.title ||
          !tool.description ||
          tool.inputSchema.type !== 'object',
      ),
    ).toEqual([]);
  });
});

describe('tools/call', () => {
  it('runs a tool with the caller and this app’s services', async () => {
    const session = await connect();
    expect(
      await resultOf(session, 'tools/call', {
        name: 'list_feeds',
        arguments: {},
      }),
    ).toMatchObject({
      structuredContent: { feeds: [], sections: [] },
    });
  });

  it('reports arguments a tool cannot take as a tool error', async () => {
    const session = await connect();
    expect(
      await resultOf(session, 'tools/call', {
        name: 'get_feed',
        arguments: { feed_id: 'not a number' },
      }),
    ).toMatchObject({ isError: true });
  });

  it('refuses a tool it does not advertise', async () => {
    const session = await connect();
    expect(
      await session.call('tools/call', { name: 'not_a_tool', arguments: {} }),
    ).toMatchObject({ error: { code: -32_602 } });
  });
});

describe('resources', () => {
  it('lists the fixed addresses and the templated ones apart', async () => {
    const session = await connect();
    const listed = await resultOf(session, 'resources/list');
    const templated = await resultOf(session, 'resources/templates/list');
    const fixed = z
      .array(z.looseObject({ uri: z.string() }))
      .parse(listed['resources'])
      .map((resource) => resource.uri);
    const templates = z
      .array(z.looseObject({ uriTemplate: z.string() }))
      .parse(templated['resourceTemplates'])
      .map((template) => template.uriTemplate);
    expect([
      fixed.includes('broadsheet://feeds'),
      templates.includes('broadsheet://feeds/{feed_id}'),
      fixed.some((uri) => uri.includes('{')),
    ]).toEqual([true, true, false]);
  });

  it('reads a fixed resource as JSON', async () => {
    const session = await connect();
    const read = await resultOf(session, 'resources/read', {
      uri: 'broadsheet://feeds',
    });
    const contents = z
      .array(
        z.looseObject({
          uri: z.string(),
          mimeType: z.string(),
          text: z.string(),
        }),
      )
      .parse(read['contents']);
    expect([contents[0]?.uri, contents[0]?.mimeType]).toEqual([
      'broadsheet://feeds',
      'application/json',
    ]);
    expect(JSON.parse(contents[0]?.text ?? '')).toEqual({ feeds: [] });
  });

  it('refuses an address no resource answers to', async () => {
    const session = await connect();
    expect(
      await session.call('resources/read', { uri: 'broadsheet://nothing' }),
    ).toMatchObject({ error: { code: -32_602 } });
  });

  it('needs an address at all', async () => {
    const session = await connect();
    // The SDK's own parameter check answers this one as an internal error.
    expect(await session.call('resources/read')).toMatchObject({
      error: { code: -32_603 },
    });
  });
});

describe('prompts', () => {
  it('lists each prompt with its arguments', async () => {
    const session = await connect();
    const listed = z
      .array(
        z.looseObject({ name: z.string(), arguments: z.array(z.unknown()) }),
      )
      .parse((await resultOf(session, 'prompts/list'))['prompts']);
    expect(
      listed.find((prompt) => prompt.name === 'research_topic')?.arguments,
    ).toEqual([expect.objectContaining({ name: 'topic', required: true })]);
  });

  it('renders a prompt with the argument filled in', async () => {
    const session = await connect();
    const rendered = await resultOf(session, 'prompts/get', {
      name: 'research_topic',
      arguments: { topic: 'rust' },
    });
    expect(
      JSON.stringify(
        z.looseObject({ messages: z.unknown() }).parse(rendered).messages,
      ),
    ).toContain('rust');
  });

  it('refuses a prompt that is missing a required argument', async () => {
    const session = await connect();
    expect(
      await session.call('prompts/get', {
        name: 'research_topic',
        arguments: {},
      }),
    ).toMatchObject({ error: { code: -32_602 } });
  });

  it('refuses an unknown prompt', async () => {
    const session = await connect();
    expect(
      await session.call('prompts/get', { name: 'not_a_prompt' }),
    ).toMatchObject({ error: { code: -32_602 } });
  });
});

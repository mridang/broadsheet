import { describe, expect, it, jest } from '@jest/globals';
import { z } from 'zod';

import { AgentService, MAX_TOOL_ROUNDS } from '@/domain/modules/agent';
import {
  ASSISTANT_MODEL,
  AnswerUnavailableError,
  InferenceService,
} from '@/domain/modules/inference';
import type { AnswerModel } from '@/domain/modules/inference';

const agent = new AgentService({ inference: new InferenceService() });

describe('toolCallsOf', () => {
  it('reads calls with object or JSON-string arguments, flat or under function', () => {
    expect(
      agent.toolCallsOf({
        tool_calls: [
          { name: 'a', arguments: { q: 1 } },
          { function: { name: 'b', arguments: '{"q":2}' } },
          { name: 'c', arguments: 'not json' },
          { arguments: {} },
        ],
      }),
    ).toEqual([
      { name: 'a', arguments: { q: 1 } },
      { name: 'b', arguments: { q: 2 } },
      { name: 'c', arguments: {} },
    ]);
  });

  it('finds none in a plain answer', () => {
    expect(agent.toolCallsOf({ response: 'x' })).toEqual([]);
    expect(agent.toolCallsOf(null)).toEqual([]);
  });
});

describe('converse', () => {
  const tools = [
    {
      type: 'function' as const,
      function: {
        name: 't',
        description: 'd',
        parameters: { type: 'object' as const, properties: {} },
      },
    },
  ];

  it('runs the tools the model calls, then answers with what it says', async () => {
    const run = jest
      .fn<AnswerModel['run']>()
      .mockResolvedValueOnce({ tool_calls: [{ name: 't', arguments: {} }] })
      .mockResolvedValueOnce({ response: 'Done.' });
    const tool = jest.fn<(call: unknown) => Promise<string>>(
      async () => 'result',
    );
    await expect(
      agent.converse({ run }, [{ role: 'user', content: 'Q' }], tools, tool),
    ).resolves.toBe('Done.');
    expect(tool).toHaveBeenCalledWith({ name: 't', arguments: {} });
    expect(run.mock.calls[1]?.[0]).toBe(ASSISTANT_MODEL);
    expect(
      z
        .looseObject({ messages: z.array(z.unknown()) })
        .parse(run.mock.calls[1]?.[1])
        .messages.at(-1),
    ).toEqual({
      role: 'tool',
      name: 't',
      content: 'result',
    });
  });

  it('offers no tools in the last round, so the model must answer', async () => {
    const run = jest.fn<AnswerModel['run']>(async (_m, input) =>
      'tools' in input && input.tools
        ? { tool_calls: [{ name: 't', arguments: {} }] }
        : { response: 'Finally.' },
    );
    await expect(
      agent.converse({ run }, [], tools, async () => 'r'),
    ).resolves.toBe('Finally.');
    expect(run).toHaveBeenCalledTimes(MAX_TOOL_ROUNDS + 1);
  });

  it('is unavailable when the model fails', async () => {
    const run = jest.fn<AnswerModel['run']>(async () => {
      throw new Error('x');
    });
    await expect(
      agent.converse({ run }, [], tools, async () => 'r'),
    ).rejects.toBeInstanceOf(AnswerUnavailableError);
  });

  it('is unavailable when the model gives no answer, with the inference error', async () => {
    const run = jest.fn<AnswerModel['run']>(async () => ({}));
    await expect(
      agent.converse({ run }, [], tools, async () => 'r'),
    ).rejects.toBeInstanceOf(AnswerUnavailableError);
  });
});

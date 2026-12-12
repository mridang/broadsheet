import { describe, expect, it, jest } from '@jest/globals';

import {
  ANSWER_MODEL,
  AnswerUnavailableError,
  InferenceService,
  THINKING_MODEL,
  TRANSCRIPTION_MODEL,
} from '@/domain/modules/inference';
import type { AnswerModel, ModelOutput } from '@/domain/modules/inference';

const inference = new InferenceService();

/** A Workers AI event stream of these lines. */
function eventStream(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 7));
      controller.enqueue(bytes.slice(7));
      controller.close();
    },
  });
}

/** Every piece a generator yields. */
async function collect(pieces: AsyncIterable<string>): Promise<string[]> {
  const out: string[] = [];
  for await (const piece of pieces) {
    out.push(piece);
  }
  return out;
}

describe('complete', () => {
  const model = (reply: ModelOutput): AnswerModel => ({
    run: jest.fn<AnswerModel['run']>(async () => reply),
  });

  it('answers with the model’s text, trimmed', async () => {
    const run = jest.fn<AnswerModel['run']>(async () => ({
      response: ' An answer. ',
    }));
    await expect(inference.complete({ run }, [])).resolves.toBe('An answer.');
    expect(run).toHaveBeenCalledWith(ANSWER_MODEL, { messages: [] });
  });

  it('is unavailable with no model bound', async () => {
    await expect(inference.complete(undefined, [])).rejects.toBeInstanceOf(
      AnswerUnavailableError,
    );
  });

  it.each([{}, { response: '  ' }, null])(
    'is unavailable when the model gives %j',
    async (reply) => {
      await expect(inference.complete(model(reply), [])).rejects.toBeInstanceOf(
        AnswerUnavailableError,
      );
    },
  );

  it('is unavailable when the model throws', async () => {
    const ai: AnswerModel = {
      run: async () => {
        throw new Error('down');
      },
    };
    await expect(inference.complete(ai, [])).rejects.toThrow('down');
  });
});

describe('replyText', () => {
  it('gives the reply text, trimmed', () => {
    expect(inference.replyText({ response: ' Hi. ' })).toBe('Hi.');
  });

  it.each([null, {}, { response: '  ' }])(
    'is unavailable when the reply is %j',
    (reply) => {
      expect(() => inference.replyText(reply)).toThrow(AnswerUnavailableError);
    },
  );
});

describe('withoutThinking', () => {
  it('takes out a thinking model’s reasoning, even unfinished', () => {
    expect(inference.withoutThinking('<think>hmm</think> Answer.')).toBe(
      'Answer.',
    );
    expect(inference.withoutThinking('<think>still going')).toBe('');
  });
});

describe('complete with a model', () => {
  it('asks the named model and strips its thinking', async () => {
    const run = jest.fn<AnswerModel['run']>(async () => ({
      response: '<think>x</think>Yes.',
    }));
    await expect(inference.complete({ run }, [], THINKING_MODEL)).resolves.toBe(
      'Yes.',
    );
    expect(run.mock.calls[0]?.[0]).toBe(THINKING_MODEL);
  });

  it('is unavailable when only thinking came back', async () => {
    const run = jest.fn<AnswerModel['run']>(async () => ({
      response: '<think>x</think>',
    }));
    await expect(inference.complete({ run }, [])).rejects.toBeInstanceOf(
      AnswerUnavailableError,
    );
  });
});

describe('modelStreamText', () => {
  it('reads the text pieces across chunk boundaries, skipping what is not text', async () => {
    expect(
      await collect(
        inference.modelStreamText(
          eventStream(
            'data: {"response":"Hel"}\n\ndata: {"response":"lo"}\n\ndata: nope\n\ndata: [DONE]\n\n',
          ),
        ),
      ),
    ).toEqual(['Hel', 'lo']);
  });
});

describe('streamAnswer', () => {
  it('asks for a stream and yields its pieces', async () => {
    const run = jest.fn<AnswerModel['run']>(async () =>
      eventStream('data: {"response":"Hi"}\n\n'),
    );
    expect(await collect(inference.streamAnswer({ run }, []))).toEqual(['Hi']);
    expect(run.mock.calls[0]?.[1]).toMatchObject({ stream: true });
  });

  it('yields a whole reply when the model does not stream', async () => {
    const run = jest.fn<AnswerModel['run']>(async () => ({ response: 'All' }));
    expect(await collect(inference.streamAnswer({ run }, []))).toEqual(['All']);
  });

  it('is unavailable with no model, or when the model fails', async () => {
    await expect(
      collect(inference.streamAnswer(undefined, [])),
    ).rejects.toBeInstanceOf(AnswerUnavailableError);
    const run = jest.fn<AnswerModel['run']>(async () => {
      throw new Error('down');
    });
    await expect(
      collect(inference.streamAnswer({ run }, [])),
    ).rejects.toBeInstanceOf(AnswerUnavailableError);
  });
});

describe('transcribe', () => {
  it('sends the audio to Whisper as base64 and answers with the text', async () => {
    const run = jest.fn<AnswerModel['run']>(async () => ({ text: ' Hello ' }));
    await expect(
      inference.transcribe({ run }, new Uint8Array([104, 105])),
    ).resolves.toBe('Hello');
    expect(run).toHaveBeenCalledWith(TRANSCRIPTION_MODEL, { audio: 'aGk=' });
  });

  it('is unavailable when nothing was heard', async () => {
    const run = jest.fn<AnswerModel['run']>(async () => ({ text: '' }));
    await expect(
      inference.transcribe({ run }, new Uint8Array([1])),
    ).rejects.toBeInstanceOf(AnswerUnavailableError);
  });
});

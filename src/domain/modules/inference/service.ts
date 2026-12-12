/**
 * @packageDocumentation
 *
 * The calls Ask AI and the archive assistant make to Workers AI: one question
 * with its reply, a reply streamed piece by piece, and a spoken question turned
 * into text. The binding is passed to each call, so a request reads it from its
 * own environment and a test passes a fake. The service holds no state, so the
 * caller builds it with `new InferenceService()`.
 */

import { isObject } from '@/domain/shared/json';
import {
  ANSWER_MODEL,
  AnswerUnavailableError,
  TRANSCRIPTION_MODEL,
} from '@/domain/modules/inference/model';
import type {
  AnswerModel,
  ChatMessage,
  ModelId,
  ModelReply,
} from '@/domain/modules/inference/model';

/** Whether a model's answer is the byte stream it sends when asked to stream. */
const isByteStream = (value: unknown): value is ReadableStream<Uint8Array> =>
  value instanceof ReadableStream;

/** The text piece of one event line, or undefined when it carries none. */
function pieceOfLine(line: string): string | undefined {
  const data = line.startsWith('data:') ? line.slice(5).trim() : '';
  if (!data || data === '[DONE]') {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(data);
    const piece = isObject(parsed) ? parsed['response'] : undefined;
    return typeof piece === 'string' ? piece : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The pieces of a byte stream, one read at a time: each read's complete lines
 * are turned into pieces, and a partial last line waits for the next read.
 */
async function* streamPieces(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  decoder: TextDecoder,
  carried: string,
): AsyncGenerator<string> {
  const { done, value } = await reader.read();
  const lines = (
    carried +
    (done ? decoder.decode() : decoder.decode(value, { stream: true }))
  ).split('\n');
  const rest = done ? '' : (lines.at(-1) ?? '');
  const complete = done ? lines : lines.slice(0, -1);
  yield* complete.flatMap((line) => {
    const piece = pieceOfLine(line);
    return piece ? [piece] : [];
  });
  if (!done) {
    yield* streamPieces(reader, decoder, rest);
  }
}

/** The calls Ask AI and the archive assistant make to Workers AI. */
export class InferenceService {
  /**
   * The text of a reply, or {@link AnswerUnavailableError} when there is none.
   * Other modules that read a reply call this too, so every failure to answer
   * throws the same error class.
   */
  replyText(out: ModelReply | null): string {
    const response = out?.response;
    if (typeof response !== 'string' || !response.trim()) {
      throw new AnswerUnavailableError('The model gave no answer.');
    }
    return response.trim();
  }

  /**
   * Asks the model once and keeps its reply as an object, or null when the
   * reply is not one. Throws {@link AnswerUnavailableError} when there is no
   * model or the call fails.
   */
  async ask(
    model: AnswerModel | undefined,
    name: ModelId | typeof TRANSCRIPTION_MODEL,
    input: Parameters<AnswerModel['run']>[1],
  ): Promise<ModelReply | null> {
    if (!model) {
      throw new AnswerUnavailableError('No model is bound.');
    }
    try {
      const out = await model.run(name, input);
      return isObject(out) ? out : null;
    } catch (error) {
      throw new AnswerUnavailableError(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /**
   * Asks the model one question and returns its reply, with the reasoning a
   * thinking model wrote taken out. The fast answer model is asked unless
   * another is named.
   */
  async complete(
    model: AnswerModel | undefined,
    messages: ChatMessage[],
    name: ModelId = ANSWER_MODEL,
  ): Promise<string> {
    const text = this.withoutThinking(
      this.replyText(await this.ask(model, name, { messages })),
    );
    if (!text) {
      throw new AnswerUnavailableError('The model gave no answer.');
    }
    return text;
  }

  /**
   * Asks the model for a streamed reply and yields the pieces of its text as
   * they arrive. A binding that does not stream gives its whole reply as one piece.
   */
  async *streamAnswer(
    model: AnswerModel | undefined,
    messages: ChatMessage[],
    name: ModelId = ANSWER_MODEL,
  ): AsyncGenerator<string> {
    if (!model) {
      throw new AnswerUnavailableError('No model is bound.');
    }
    const out = await model
      .run(name, { messages, stream: true })
      .catch((error: unknown) => {
        throw new AnswerUnavailableError(
          error instanceof Error ? error.message : String(error),
        );
      });
    if (!isByteStream(out)) {
      yield this.replyText(isObject(out) ? out : null);
      return;
    }
    yield* this.modelStreamText(out);
  }

  /**
   * The text pieces of a Workers AI event stream: each `data:` line holds
   * `{"response": "…"}`, and `data: [DONE]` ends it.
   */
  modelStreamText(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
    return streamPieces(stream.getReader(), new TextDecoder(), '');
  }

  /**
   * Turns a spoken question into text with Whisper. The recording is at most
   * `MAX_AUDIO_BYTES` long, which the route checks before it gets here.
   */
  async transcribe(
    model: AnswerModel | undefined,
    audio: Uint8Array,
  ): Promise<string> {
    const binary = Array.from(
      { length: Math.ceil(audio.length / 0x80_00) },
      (_, chunk) =>
        String.fromCodePoint(
          ...audio.subarray(chunk * 0x80_00, (chunk + 1) * 0x80_00),
        ),
    ).join('');
    const out = await this.ask(model, TRANSCRIPTION_MODEL, {
      audio: btoa(binary),
    });
    const text = typeof out?.text === 'string' ? out.text.trim() : '';
    if (!text) {
      throw new AnswerUnavailableError('Nothing could be heard.');
    }
    return text;
  }

  /** A reply with the reasoning of a thinking model (`<think>…</think>`) taken out. */
  withoutThinking(text: string): string {
    return text.replaceAll(/<think>[\s\S]*?(<\/think>|$)/gu, '').trim();
  }
}

/**
 * Reading a story aloud, behind one small interface so the browser's own voice
 * can later give way to recorded audio (Workers AI speech, say, kept in R2)
 * without touching the button.
 */
export interface ReadAloud {
  /**
   * Starts reading `text`, stopping anything already being read: from
   * character `from` on, at `rate` (1 is normal), telling `onProgress` how far
   * it has got. `onEnd` says whether the reading came to its end (true) or
   * was stopped or failed.
   */
  play(
    text: string,
    onEnd: (completed: boolean) => void,
    options?: PlayOptions,
  ): void;
  /** Stops reading. */
  stop(): void;
}

/** How a reading starts and reports. */
export type PlayOptions = Readonly<{
  rate?: number;
  from?: number;
  onProgress?: (position: number) => void;
}>;

/** The part of the Web Speech API this module uses. */
export type SpeechHost = Readonly<{
  speechSynthesis?: Pick<SpeechSynthesis, 'speak' | 'cancel'>;
  SpeechSynthesisUtterance?: new (text: string) => SpeechSynthesisUtterance;
}>;

/** The one utterance being read, with the reader's callback for its end. */
type Active = Readonly<{
  utterance: SpeechSynthesisUtterance;
  onEnd: (completed: boolean) => void;
}>;

/**
 * A reader over the browser's speech synthesis. What is being read now is kept
 * in `active`: the browser ends a cancelled utterance a moment later, so a
 * stale end is ignored rather than stopping the next one.
 */
class SpeechReader implements ReadAloud {
  private active: Active | null = null;

  constructor(
    private readonly synth: Pick<SpeechSynthesis, 'speak' | 'cancel'>,
    private readonly utteranceClass: new (
      text: string,
    ) => SpeechSynthesisUtterance,
  ) {}

  play(
    text: string,
    onEnd: (completed: boolean) => void,
    { rate = 1, from = 0, onProgress }: PlayOptions = {},
  ): void {
    this.finish();
    this.synth.cancel();
    const start = from > 0 && from < text.length ? from : 0;
    const utterance = Object.assign(
      new this.utteranceClass(text.slice(start)),
      { rate },
    );
    if (onProgress) {
      utterance.addEventListener('boundary', (event) =>
        onProgress(start + event.charIndex),
      );
    }
    utterance.addEventListener('end', () => this.finish(utterance, true));
    utterance.addEventListener('error', () => this.finish(utterance));
    this.active = { utterance, onEnd };
    this.synth.speak(utterance);
  }

  stop(): void {
    this.finish();
    this.synth.cancel();
  }

  private finish(
    utterance?: SpeechSynthesisUtterance,
    completed = false,
  ): void {
    if (!this.active || (utterance && this.active.utterance !== utterance)) {
      return;
    }
    const { onEnd } = this.active;
    this.active = null;
    onEnd(completed);
  }
}

/** A reader using the browser's speech synthesis, or `null` where it has none. */
export function webSpeech(host: SpeechHost): ReadAloud | null {
  const synth = host.speechSynthesis;
  const Utterance = host.SpeechSynthesisUtterance;
  if (!synth || !Utterance) {
    return null;
  }
  return new SpeechReader(synth, Utterance);
}

/** What is read for a story: its headline, then its excerpt. */
export function spokenText(title: string, excerpt: string): string {
  return [title, excerpt].flatMap((s) => s.trim() || []).join('. ');
}

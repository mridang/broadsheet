'use client';

import { useState, useSyncExternalStore } from 'react';

import { transcribeAudio } from '@/app/(site)/article/[id]/_components/answer-requests';
import { useApiAction } from '@/domain/views/http';
import { buttonClass } from '@/lib/ui';
import { ErrorText } from '@/domain/site/views/look';
import type { ReactElement } from 'react';

/** Whether a browser can record never changes, so nothing is subscribed. */
function noChanges(): () => void {
  return () => undefined;
}

/** The audio a recorder has produced so far, in the order it came. */
class Chunks {
  private parts: readonly Blob[] = [];

  add(part: Blob): void {
    this.parts = [...this.parts, part];
  }

  blob(type: string): Blob {
    return new Blob([...this.parts], { type });
  }
}

/**
 * Ask by voice: the first press records from the microphone, the second stops
 * and hands what was said (transcribed by the server) to `onText`. Shows
 * nothing until the page knows the browser can record.
 */
export function VoiceButton({
  onText,
  disabled,
}: Readonly<{
  onText: (text: string) => void;
  disabled?: boolean;
}>): ReactElement | null {
  const { busy, error, run } = useApiAction();
  const [recording, setRecording] = useState(false);
  const [recorder, setRecorder] = useState<MediaRecorder | null>(null);
  // False on the server and while hydrating, so both render the same.
  const supported = useSyncExternalStore(
    noChanges,
    () => 'MediaRecorder' in globalThis,
    () => false,
  );
  if (!supported) {
    return null;
  }
  const start = async (): Promise<void> => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = new Chunks();
    const rec = new MediaRecorder(stream);
    rec.addEventListener('dataavailable', (event) => {
      chunks.add(event.data);
    });
    rec.addEventListener('stop', () => {
      // eslint-disable-next-line functional/no-loop-statements -- stops each of the stream's tracks
      for (const track of stream.getTracks()) {
        track.stop();
      }
      const audio = chunks.blob(rec.mimeType || 'audio/webm');
      void run(
        async () => onText(await transcribeAudio(audio)),
        'Could not hear that.',
      );
    });
    rec.start();
    setRecorder(rec);
    setRecording(true);
  };
  const toggle = (): void => {
    if (recording) {
      recorder?.stop();
      setRecording(false);
    } else {
      void start().catch(() => setRecording(false));
    }
  };
  const label = (): string => {
    if (recording) {
      return 'Stop';
    }
    if (busy) {
      return 'Listening…';
    }
    return 'Speak';
  };
  return (
    <>
      <button
        type="button"
        className={buttonClass({ variant: 'outline' })}
        disabled={(disabled ?? false) || busy}
        aria-pressed={recording}
        onClick={toggle}
      >
        {label()}
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </>
  );
}

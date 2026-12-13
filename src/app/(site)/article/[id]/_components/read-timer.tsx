'use client';

import { useEffect } from 'react';

import {
  markRead,
  recordReadTime,
} from '@/app/(site)/_components/story-requests';

/** Time kept in view, counted across the page being hidden and shown. */
export interface ReadClock {
  /** The page came into view at `now` (milliseconds). */
  show(now: number): void;
  /** The page left view at `now`; the whole seconds in view so far. */
  hide(now: number): number;
}

/** The clock's running state: when it was last shown, and the time spent so far. */
class Clock implements ReadClock {
  private shown: number | null;
  private spent = 0;

  constructor(visible: boolean, now: number) {
    this.shown = visible ? now : null;
  }

  show(at: number): void {
    this.shown ??= at;
  }

  hide(at: number): number {
    if (this.shown !== null) {
      this.spent += at - this.shown;
    }
    this.shown = null;
    return Math.round(this.spent / 1000);
  }
}

/** A clock that starts in view at `now` when `visible`. */
export function readClock(visible: boolean, now: number): ReadClock {
  return new Clock(visible, now);
}

/**
 * Notes the story as read when its page opens, and how long the reader kept
 * it in view each time they hide or leave it, so trending can rank the
 * stories people read through. Renders nothing.
 */
export function ReadTimer({ id }: Readonly<{ id: number }>): null {
  useEffect(() => {
    markRead(id);
    const clock = readClock(document.visibilityState === 'visible', Date.now());
    function onChange() {
      if (document.visibilityState === 'visible') {
        clock.show(Date.now());
      } else {
        recordReadTime(id, clock.hide(Date.now()));
      }
    }
    function onLeave() {
      recordReadTime(id, clock.hide(Date.now()));
    }
    document.addEventListener('visibilitychange', onChange);
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [id]);
  return null;
}

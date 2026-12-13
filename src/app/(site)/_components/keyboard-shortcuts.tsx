'use client';

import { useEffect, useRef, useState } from 'react';

import { SHORTCUTS, matchSections } from '@/app/(site)/_components/shortcuts';
import { handleKey } from '@/app/(site)/_components/keyboard-handlers';
import { STORY } from '@/app/(site)/_components/keyboard-scene';
import { buttonClass } from '@/lib/ui';
import type { Desk, Ui } from '@/app/(site)/_components/keyboard-scene';
import type { ReactElement } from 'react';

/**
 * NewsBlur's reading keys on the paper, listed in full by `?`. They move
 * between stories, sections and editions; open, expand, collapse, save, mark
 * and read aloud the focused story; and hide the top bar or go full screen. Keys typed into a field are left alone. The stories' links take
 * the focus, so Tab, the focus ring and a screen reader all follow the same
 * place j and k do.
 */
export function KeyboardShortcuts(): ReactElement {
  const help = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const [sections, setSections] = useState<Desk[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const ui: Ui = { help, picker, setSections, setQuery };
    const onKey = (event: KeyboardEvent) => {
      handleKey(event, ui);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const shown = matchSections(
    sections.map((s) => s.name),
    query,
  ).map((index) => sections[index]!);

  /** Focus the first story of a section, and close the picker. */
  function choose(desk: Desk) {
    picker.current?.close();
    const story = document.querySelectorAll<HTMLElement>(STORY)[desk.first];
    story?.focus();
    story?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <>
      <dialog
        ref={help}
        className="m-auto max-h-[85dvh] w-full max-w-md rounded-card border border-line bg-surface p-6 text-ink shadow-overlay backdrop:bg-black/40 max-sm:max-w-[calc(100vw-2rem)]"
        aria-labelledby="keyhelp-title"
      >
        <h2 id="keyhelp-title" className="text-lg font-semibold">
          Keyboard shortcuts
        </h2>
        <dl className="mt-4 divide-y divide-line text-sm">
          {SHORTCUTS.map(([keys, does]) => (
            <div key={keys} className="flex gap-4 py-2">
              <dt className="w-24 shrink-0">
                <kbd className="rounded-control border border-line bg-ink/5 px-1.5 py-0.5 font-mono text-xs">
                  {keys}
                </kbd>
              </dt>
              <dd className="text-muted">{does}</dd>
            </div>
          ))}
        </dl>
        <form method="dialog" className="mt-5">
          <button
            type="submit"
            className={buttonClass({ variant: 'outline', size: 'sm' })}
          >
            Close
          </button>
        </form>
      </dialog>
      <dialog
        ref={picker}
        className="m-auto w-full max-w-md rounded-card border border-line bg-surface p-6 text-ink shadow-overlay backdrop:bg-black/40 max-sm:max-w-[calc(100vw-2rem)]"
        aria-labelledby="goto-title"
      >
        <h2 id="goto-title" className="text-lg font-semibold">
          Go to a section
        </h2>
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (shown[0]) {
              choose(shown[0]);
            }
          }}
        >
          <input
            type="search"
            aria-label="Section name"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="w-full"
          />
        </form>
        <dl className="mt-3 max-h-80 overflow-y-auto">
          {shown.map((desk) => (
            <div key={desk.first}>
              <dd>
                <button
                  type="button"
                  className={buttonClass({
                    variant: 'ghost',
                    size: 'sm',
                    className: 'w-full justify-start font-medium',
                  })}
                  onClick={() => choose(desk)}
                >
                  {desk.name}
                </button>
              </dd>
            </div>
          ))}
        </dl>
      </dialog>
    </>
  );
}

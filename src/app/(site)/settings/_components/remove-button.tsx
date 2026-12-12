'use client';

import { useApiAction } from '@/domain/views/http';
import { buttonClass } from '@/lib/ui';
import { ErrorText } from '@/domain/site/views/look';
import type { ReactElement } from 'react';

/** A "Remove" on a settings row: runs `remove`, then reloads to show the change. */
export function RemoveButton({
  remove,
  label = 'Remove',
  failure,
}: Readonly<{
  remove: () => Promise<void>;
  label?: string;
  failure: string;
}>): ReactElement {
  const { busy, error, run } = useApiAction(() => globalThis.location.reload());
  return (
    <div>
      <button
        type="button"
        className={buttonClass({ variant: 'danger', size: 'sm' })}
        disabled={busy}
        onClick={() => {
          void run(remove, failure);
        }}
      >
        {label}
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

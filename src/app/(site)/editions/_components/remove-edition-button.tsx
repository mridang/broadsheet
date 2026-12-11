'use client';

import { useApiAction } from '@/domain/http/views';
import { removeEdition } from '@/app/(site)/editions/_components/edition-requests';
import { buttonClass } from '@/lib/ui';
import { ErrorText } from '@/domain/site/views/look';
import type { ReactElement } from 'react';

/** "Remove" on a custom edition; its stored issues go with it. */
export function RemoveEditionButton({
  id,
}: Readonly<{ id: number }>): ReactElement {
  const { busy, error, run } = useApiAction(() => globalThis.location.reload());
  return (
    <div>
      <button
        type="button"
        className={buttonClass({ variant: 'danger', size: 'sm' })}
        disabled={busy}
        onClick={() => {
          void run(
            async () => removeEdition(id),
            'Could not remove that edition.',
          );
        }}
      >
        Remove
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

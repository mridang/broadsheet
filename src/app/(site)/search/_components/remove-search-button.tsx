'use client';

import { useApiAction } from '@/domain/http/views';
import { buttonClass } from '@/lib/ui';
import { ErrorText } from '@/domain/site/views/look';
import { removeSearch } from '@/app/(site)/search/_components/search-requests';
import type { ReactElement } from 'react';

/** "Remove" on a saved search. */
export function RemoveSearchButton({
  id,
}: Readonly<{ id: number }>): ReactElement {
  const { busy, error, run } = useApiAction(() => globalThis.location.reload());
  return (
    <>
      <button
        type="button"
        className={buttonClass({ variant: 'danger', size: 'xs' })}
        disabled={busy}
        onClick={() => {
          void run(
            async () => removeSearch(id),
            'Could not remove that search.',
          );
        }}
      >
        Remove
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </>
  );
}

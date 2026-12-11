'use client';

import { useApiAction } from '@/domain/http/views';
import { buttonClass } from '@/lib/ui';
import { ErrorText } from '@/domain/site/views/look';
import { saveSearch } from '@/app/(site)/search/_components/search-requests';
import type { ReactElement } from 'react';

/** "Save this search" under the results: keeps the words to run again. */
export function SaveSearchButton({
  query,
  feedId,
}: Readonly<{ query: string; feedId?: string }>): ReactElement {
  const { busy, error, run } = useApiAction(() => globalThis.location.reload());
  return (
    <div>
      <button
        type="button"
        className={buttonClass({ variant: 'outline', size: 'sm' })}
        disabled={busy}
        onClick={() => {
          void run(
            async () => saveSearch(query, feedId),
            'Could not save that search.',
          );
        }}
      >
        Save this search
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

'use client';

import { deleteConversation } from '@/app/(site)/assistant/_components/assistant-requests';
import { useApiAction } from '@/domain/http/views';
import { buttonClass } from '@/lib/ui';
import { ErrorText } from '@/domain/site/views/look';
import type { ReactElement } from 'react';

/** "Delete" beside a past conversation; reloads the assistant without it. */
export function DeleteConversationButton({
  id,
}: Readonly<{ id: string }>): ReactElement {
  const { busy, error, run } = useApiAction(() =>
    globalThis.location.assign('/assistant'),
  );
  return (
    <div>
      <button
        type="button"
        className={buttonClass({ variant: 'danger', size: 'xs' })}
        disabled={busy}
        onClick={() => {
          void run(
            async () => deleteConversation(id),
            'Could not delete that conversation.',
          );
        }}
      >
        Delete
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

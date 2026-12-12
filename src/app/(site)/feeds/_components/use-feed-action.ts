'use client';

import { useApiAction } from '@/domain/views/http';
import type { ApiAction } from '@/domain/views/http';

/**
 * Shared behaviour of the controls on the feed manager: the generic
 * {@link useApiAction}, reloading the page on success so the change shows.
 */
export function useFeedAction(): ApiAction {
  return useApiAction(() => globalThis.location.reload());
}

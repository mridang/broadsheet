/**
 * @packageDocumentation
 *
 * Preferences: what a person chose about clustering, reading and the editor's
 * note.
 *
 * @example
 * ```ts
 * const preferences = new PreferencesService(new PreferencesRepository(db));
 * const mine = await preferences.get(userId);
 * await preferences.update(userId, { mark_read_on_open: false });
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { DEFAULT_PREFERENCES } from '@/domain/modules/preferences/model';
export type {
  BriefingFrequency,
  Intelligence,
  Preferences,
} from '@/domain/modules/preferences/model';
export { PreferencesRepository } from '@/domain/modules/preferences/repository';
export { PreferencesService } from '@/domain/modules/preferences/service';
export type { PreferencesPorts } from '@/domain/modules/preferences/ports';

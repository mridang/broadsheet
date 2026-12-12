/**
 * @packageDocumentation
 *
 * The rules of preferences: read them with defaults, change some, and list
 * everyone who changed any.
 */

import type { PreferencesRepository } from '@/domain/modules/preferences/repository';
import type { Preferences } from '@/domain/modules/preferences/model';

/** The preferences of the people who use the paper. */
export class PreferencesService {
  constructor(readonly store: PreferencesRepository) {}

  /** A person's preferences, with the defaults for what they never set. */
  async get(userId: number): Promise<Preferences> {
    return this.store.getPreferences(userId);
  }

  /** Change some of a person's preferences; returns all of them. */
  async update(
    userId: number,
    changes: Partial<Preferences>,
  ): Promise<Preferences> {
    return this.store.updatePreferences(userId, changes);
  }

  /** Everyone who changed a preference, with their preferences. */
  async all(): Promise<Map<number, Preferences>> {
    return this.store.allPreferences();
  }
}

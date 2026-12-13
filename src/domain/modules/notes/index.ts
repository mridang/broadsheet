/**
 * @packageDocumentation
 *
 * Notes: the briefings written for a person. A briefing is a note a person is sent
 * for a slot on a local day, and the stories it covers. The module owns the
 * `briefings` table; a second write for the same slot and day replaces the first.
 * Choosing the stories and writing the note are the work of the briefing and
 * composer modules.
 *
 * @example
 * ```ts
 * const notes = new NotesService(new NotesRepository(db));
 * const latest = await notes.listBriefings(userId, 10);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own table, and it
 * calls no other module, so `ports.ts` declares no interface.
 */

export { NotesRepository } from '@/domain/modules/notes/repository';
export { NotesService } from '@/domain/modules/notes/service';
export type { NotesPorts } from '@/domain/modules/notes/ports';
export type { NewBriefing, StoredBriefing } from '@/domain/modules/notes/model';

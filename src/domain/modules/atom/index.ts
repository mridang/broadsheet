/**
 * @packageDocumentation
 *
 * Atom (RFC 4287) documents for `/feed.xml`: a list of stories written out so
 * any feed reader can follow a person's saves, a section or their edition.
 * The module keeps no state and needs nothing from the rest of the app, so a
 * caller builds an `AtomService` where it writes a feed or escapes text, and
 * takes the entry and feed shapes from this barrel.
 *
 * @example
 * ```ts
 * const atom = new AtomService();
 * const xml = atom.atomXml({ id, title, self, site, updated, entries });
 * const safe = atom.escapeXml(userText);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export type { AtomEntry, AtomFeed } from '@/domain/modules/atom/model';
export type { AtomPorts } from '@/domain/modules/atom/ports';
export { AtomService } from '@/domain/modules/atom/service';

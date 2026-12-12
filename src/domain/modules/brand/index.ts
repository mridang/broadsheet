/**
 * @packageDocumentation
 *
 * The site's brand: what it calls itself, where it lives, where its source and
 * contact details are, the dates of its legal pages, and the structured data
 * (schema.org JSON-LD) that describes it to search engines and assistants.
 * The constants are plain values any page or outbound fetch may import; the
 * `BrandService` builds the structured data from them.
 *
 * @example
 * ```ts
 * const brand = new BrandService();
 * const json = brand.jsonLdText(brand.landingJsonLd());
 * const name = SITE_NAME;
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  CONTACT_EMAIL,
  PRIVACY_LAST_UPDATED,
  SITE_APPLICATION_CATEGORY,
  SITE_DESCRIPTION,
  SITE_FEATURES,
  SITE_NAME,
  SITE_REQUIREMENTS,
  SITE_TITLE,
  SITE_URL,
  SOURCE_URL,
  TERMS_LAST_UPDATED,
} from '@/domain/modules/brand/model';
export type { BrandPorts } from '@/domain/modules/brand/ports';
export { BrandService } from '@/domain/modules/brand/service';

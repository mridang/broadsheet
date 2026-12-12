/**
 * @packageDocumentation
 *
 * The shapes the filters module hands out. They are declared once in the shared
 * shapes leaf, because other modules and the read models describe the same rows,
 * and are named here so a caller can import them from the module that owns them.
 */

export type {
  Classifier,
  ClassifierInput,
  SavedSearch,
} from '@/domain/shared/shapes';

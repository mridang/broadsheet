/**
 * @packageDocumentation
 *
 * Training the paper: the person's classifiers, listed, added and removed.
 * Each runs as the signed-in person, as the feed controllers do.
 */

import { lazyCookieResolver, liveUid } from '@/domain/api/auth';
import {
  classifierResource,
  parseClassifierInput,
} from '@/domain/api/classifier-resource';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/app/_api/feeds';
import { newestPage } from '@/app/_api/paging';
import { Api, ApiError } from '@/lib/api';
import { appOrigins, runtime } from '@/lib/cloudflare';
import { services } from '@/domain/services';
import type { Classifier, ClassifierInput } from '@/domain/modules/filters';
import type { Parse } from '@/lib/endpoint';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** The classifier a JSON body names, checked as the body is read. */
const classifierBody: Parse<ClassifierInput> = (body) => {
  const parsed = parseClassifierInput(body);
  return parsed.ok ? { ok: true, value: parsed.input } : parsed;
};

/** What a POST answers with: the classifier, and whether it was new. */
interface Saved {
  readonly classifier: Classifier;
  readonly created: boolean;
}

/** The path of one of the person's classifiers. */
const classifierPath = (c: Classifier) => `/api/users/self/classifiers/${c.id}`;

/**
 * `GET /api/users/self/classifiers?limit&cursor`: the person's classifiers,
 * newest first, a page at a time. 400 for a bad limit or cursor.
 *
 * `POST /api/users/self/classifiers` {kind, value, score, feed_id?,
 * section_id?}: train the paper, everywhere or only in one feed or section.
 * 201 with the classifier and its `Location`; 200 with it when one for the
 * same kind and value was there (its score now the one sent); 400 for a body
 * that is not a valid classifier or names a feed or section the person does
 * not have, 415 for a non-JSON body.
 *
 * Both answer 401/403 when not signed in or cross-site.
 */
export function createClassifiersCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
    origin: (request) => appOrigins.of(request),
  })
    .on('GET', {
      list: true,
      headers: { 'Cache-Control': 'no-store' },
      view: (classifier: Classifier) => classifierResource(classifier),
      handle: async ({ caller: uid, page }) =>
        newestPage(
          await services().filters.listClassifiers(uid),
          (c) => ({ key: c.created_at ?? '', id: String(c.id) }),
          { after: page.after, limit: page.limit },
        ),
    })
    .on('POST', {
      input: classifierBody,
      body: {
        notObject: 'The classifier must be a JSON object.',
        invalid: 'The classifier is not valid.',
      },
      created: (out: Saved) => out.created,
      location: (out: Saved) => classifierPath(out.classifier),
      view: (out: Saved) => classifierResource(out.classifier),
      handle: async ({ input, caller: uid }) => {
        const repo = services();
        const errors = [
          ...(input.kind === 'feed' &&
          !(await repo.models.feeds.getFeed(uid, Number(input.value)))
            ? ['value: no such feed.']
            : []),
          ...(input.scope_feed_id !== undefined &&
          !(await repo.models.feeds.getFeed(uid, input.scope_feed_id))
            ? ['feed_id: no such feed.']
            : []),
          ...(input.scope_section_id !== undefined &&
          !(await repo.subscriptions.getSection(uid, input.scope_section_id))
            ? ['section_id: no such section.']
            : []),
        ];
        if (errors.length > 0) {
          throw ApiError.badRequest('The classifier is not valid.', errors);
        }
        const result = await repo.filters.addClassifier(uid, input);
        if (result.classifier.score > 0) {
          runtime.runInBackground(
            services().deliverWebhooks.run(
              uid,
              'like',
              classifierResource(result.classifier),
            ),
          );
        }
        return result;
      },
    });
}

/** The classifier-collection controller bound to the production resolver. */
export const classifiersCollection = createClassifiersCollection();

/**
 * `DELETE /api/users/self/classifiers/:id`: forget a classifier. 204, 404 when
 * the person has no such classifier (or the id cannot name one), 401/403 when
 * not signed in or cross-site.
 */
export function createClassifierItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  }).on('DELETE', {
    handle: async ({ caller: uid, request }) => {
      const id = parseFeedId(idOf(request));
      if (
        id === undefined ||
        !(await services().filters.removeClassifier(uid, id))
      ) {
        throw ApiError.notFound('classifier');
      }
    },
  });
}

/** The classifier-item controller bound to the production resolver. */
export const classifierItem = createClassifierItem();

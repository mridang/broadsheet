/**
 * @packageDocumentation
 *
 * The app's own health check. It answers what this app checks about itself,
 * beyond whether the Worker is up and the database is bound, which the health
 * route reports on its own. An app with nothing more to check answers that all
 * is well.
 */

import type { AppHealth } from '@/domain/modules/health/model';

/** The app's own health check, asked by `GET /health` and the app's shell. */
export class HealthService {
  /**
   * The app's own check: nothing beyond the Worker answering, so it is always
   * healthy. An app that checks more answers `ok: false` here, which turns the
   * health route's answer into a 503, and puts its facts in `details`.
   */
  async check(): Promise<AppHealth> {
    return { ok: true, details: {} };
  }
}

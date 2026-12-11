/**
 * @packageDocumentation
 *
 * The editions module's service: what callers ask of it.
 */

import type { EditionsRepository } from '@/domain/modules/editions/repository';

/** The editions module. */
export class EditionsService {
  constructor(readonly store: EditionsRepository) {}

  async briefedSince(
    ...args: Parameters<EditionsRepository['briefedSince']>
  ): ReturnType<EditionsRepository['briefedSince']> {
    return this.store.briefedSince(...args);
  }

  async getCustomEdition(
    ...args: Parameters<EditionsRepository['getCustomEdition']>
  ): ReturnType<EditionsRepository['getCustomEdition']> {
    return this.store.getCustomEdition(...args);
  }

  async removeCustomEdition(
    ...args: Parameters<EditionsRepository['removeCustomEdition']>
  ): ReturnType<EditionsRepository['removeCustomEdition']> {
    return this.store.removeCustomEdition(...args);
  }

  async getEditionIssue(
    ...args: Parameters<EditionsRepository['getEditionIssue']>
  ): ReturnType<EditionsRepository['getEditionIssue']> {
    return this.store.getEditionIssue(...args);
  }

  async getIssue(
    ...args: Parameters<EditionsRepository['getIssue']>
  ): ReturnType<EditionsRepository['getIssue']> {
    return this.store.getIssue(...args);
  }

  async findBriefing(
    ...args: Parameters<EditionsRepository['findBriefing']>
  ): ReturnType<EditionsRepository['findBriefing']> {
    return this.store.findBriefing(...args);
  }

  async updateCustomEdition(
    ...args: Parameters<EditionsRepository['updateCustomEdition']>
  ): ReturnType<EditionsRepository['updateCustomEdition']> {
    return this.store.updateCustomEdition(...args);
  }

  async saveIssue(
    ...args: Parameters<EditionsRepository['saveIssue']>
  ): ReturnType<EditionsRepository['saveIssue']> {
    return this.store.saveIssue(...args);
  }

  async addCustomEdition(
    ...args: Parameters<EditionsRepository['addCustomEdition']>
  ): ReturnType<EditionsRepository['addCustomEdition']> {
    return this.store.addCustomEdition(...args);
  }

  async listCustomEditions(
    ...args: Parameters<EditionsRepository['listCustomEditions']>
  ): ReturnType<EditionsRepository['listCustomEditions']> {
    return this.store.listCustomEditions(...args);
  }

  async saveBriefing(
    ...args: Parameters<EditionsRepository['saveBriefing']>
  ): ReturnType<EditionsRepository['saveBriefing']> {
    return this.store.saveBriefing(...args);
  }

  async getBriefing(
    ...args: Parameters<EditionsRepository['getBriefing']>
  ): ReturnType<EditionsRepository['getBriefing']> {
    return this.store.getBriefing(...args);
  }

  async saveEditionIssue(
    ...args: Parameters<EditionsRepository['saveEditionIssue']>
  ): ReturnType<EditionsRepository['saveEditionIssue']> {
    return this.store.saveEditionIssue(...args);
  }

  async listIssues(
    ...args: Parameters<EditionsRepository['listIssues']>
  ): ReturnType<EditionsRepository['listIssues']> {
    return this.store.listIssues(...args);
  }

  async allCustomEditions(
    ...args: Parameters<EditionsRepository['allCustomEditions']>
  ): ReturnType<EditionsRepository['allCustomEditions']> {
    return this.store.allCustomEditions(...args);
  }

  async listBriefings(
    ...args: Parameters<EditionsRepository['listBriefings']>
  ): ReturnType<EditionsRepository['listBriefings']> {
    return this.store.listBriefings(...args);
  }
}

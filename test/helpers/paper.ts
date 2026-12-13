/**
 * @packageDocumentation
 *
 * The paper's test set-up: the services and workflows that lay out, brief and
 * store issues, built over a database the test owns, with a Workers AI binding
 * that answers with a fixed reply and records each model it is asked for. The
 * reply is returned at once, so a test that needs a note never waits.
 */

import { dataServices } from '@/domain/data';
import { RiversRepository, RiversService } from '@/domain/modules/rivers';
import { BriefingService, StoryLength } from '@/domain/modules/briefing';
import { coverageBoost, hostOf, weight } from '@/domain/render/tiers';
import { ComposerService } from '@/domain/modules/composer';
import { SectionsService } from '@/domain/modules/sections';
import { BriefingFor } from '@/domain/workflows/briefing-for';
import { BuildCandidates } from '@/domain/workflows/build-candidates';
import { ComposeLayout } from '@/domain/workflows/compose-layout';
import { EditionIssueFor } from '@/domain/workflows/edition-issue-for';
import { EditionPick } from '@/domain/workflows/edition-pick';
import { IssueArticles } from '@/domain/workflows/issue-articles';
import { IssueFor } from '@/domain/workflows/issue-for';
import { PublishEditionIssue } from '@/domain/workflows/publish-edition-issue';
import { PublishIssue } from '@/domain/workflows/publish-issue';
import { StoredEditionIssue } from '@/domain/workflows/stored-edition-issue';
import { StoredIssue } from '@/domain/workflows/stored-issue';
import { FrontPageRivers } from '@/domain/workflows/front-page-rivers';
import { ListRiverChoices } from '@/domain/workflows/list-river-choices';
import { ListRiverStories } from '@/domain/workflows/list-river-stories';
import { OwnsRiverTarget } from '@/domain/workflows/owns-river-target';
import { fixtureEnv } from '../domain/fixtures';
import type { Data } from '@/domain/data';
import type { Database } from '@/domain/db/client';
import type { ScrapedItem } from '@/domain/scraping/codec';

/** A day the fixtures are laid out for. */
export const DAY = '2026-11-01';

/** A scraped story, numbered, with what a test names changed. */
export const item = (
  n: number,
  over: Partial<ScrapedItem> = {},
): ScrapedItem => ({
  url: `https://x.test/${n}`,
  title: `Story ${n}`,
  source: 'X',
  favicon: '',
  summary: '',
  image: '',
  published_at: '',
  points: n,
  ...over,
});

/** Builds the paper's services over `db`, with a model that answers `reply` and records its calls. */
export function paperServices(db: Database, reply: unknown) {
  const calls: string[] = [];
  const env = fixtureEnv({
    AI: {
      run: async (model: string) => {
        calls.push(model);
        return { response: reply };
      },
    },
  });
  const ai = env.AI;
  const repo: Data = dataServices(db, { AI: ai });
  const sections = new SectionsService();
  const storyLength = new StoryLength();
  const briefing = new BriefingService({
    sections,
    scores: { weight, coverageBoost },
  });
  const composer = new ComposerService({
    ai: () => ai,
    sections,
    text: { words: (a) => storyLength.words(a), hostOf },
    wait: async () => {},
  });
  const candidates = new BuildCandidates(
    repo.filters,
    repo.models.reading,
    repo.articles,
  );
  const issueArticles = new IssueArticles(repo.articles);
  const briefingFor = new BriefingFor(
    repo.articles,
    sections,
    briefing,
    composer,
    candidates,
    issueArticles,
  );
  const composeLayout = new ComposeLayout(
    repo.models.feeds,
    repo.models.reading,
    repo.filters,
    repo.subscriptions,
    repo.preferences,
    repo.articles,
    repo.headings,
  );
  const editionPick = new EditionPick(repo.articles, repo.reading);
  const storedIssue = new StoredIssue(repo.issues, sections);
  const storedEditionIssue = new StoredEditionIssue(repo.editions, sections);
  return {
    calls,
    repo,
    issueArticles,
    composeLayout,
    briefingFor,
    editionPick,
    storedIssue,
    storedEditionIssue,
    issueFor: new IssueFor(storedIssue, composeLayout),
    editionIssueFor: new EditionIssueFor(
      storedEditionIssue,
      composeLayout,
      editionPick,
    ),
    publishIssue: new PublishIssue(
      repo.prompts,
      composeLayout,
      repo.preferences,
      repo.issues,
      briefingFor,
    ),
    publishEditionIssue: new PublishEditionIssue(
      composeLayout,
      editionPick,
      repo.preferences,
      repo.editions,
      briefingFor,
    ),
  };
}

/** A signed-in reader with one feed whose source is `sourceId`. */
export async function seedReader(
  repo: Data,
): Promise<{ readonly uid: number; readonly sourceId: number }> {
  const user = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
  const feed = await repo.models.feeds.addFeed(
    user.id,
    'https://x.test/rss',
    'X',
  );
  return { uid: user.id, sourceId: feed!.source_id };
}

/** The river services and workflows, built over `db` from the paper's services. */
export function riverServices(db: Database) {
  const paper = paperServices(db, '');
  const { models, subscriptions, filters, editions, articles, headings } =
    paper.repo;
  const { feeds, reading } = models;
  const rivers = new RiversService(new RiversRepository(db));
  const ownsRiverTarget = new OwnsRiverTarget(
    feeds,
    subscriptions,
    filters,
    editions,
    headings,
  );
  const listRiverChoices = new ListRiverChoices(
    feeds,
    subscriptions,
    filters,
    editions,
    headings,
  );
  const listRiverStories = new ListRiverStories(
    rivers,
    ownsRiverTarget,
    feeds,
    reading,
    filters,
    editions,
    articles,
    paper.editionIssueFor,
  );
  return {
    repo: paper.repo,
    rivers,
    ownsRiverTarget,
    listRiverChoices,
    listRiverStories,
    frontPageRivers: new FrontPageRivers(
      rivers,
      listRiverChoices,
      listRiverStories,
    ),
  };
}

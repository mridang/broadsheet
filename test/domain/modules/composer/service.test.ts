import { describe, expect, it } from '@jest/globals';

import {
  BRIEFING_MODEL,
  BRIEFING_MODELS,
  ComposerService,
} from '@/domain/modules/composer';
import { StoryLength } from '@/domain/modules/briefing';
import { SectionsService } from '@/domain/modules/sections';
import { hostOf } from '@/domain/render/tiers';
import { fixtureAi, fixtureArticle } from '../../fixtures';
import type { Article } from '@/domain/modules/articles';
import type { Candidate, Choice } from '@/domain/modules/briefing';

const sections = new SectionsService();
const storyLength = new StoryLength();
const storyText = {
  words: (a: Pick<Article, 'body_text' | 'summary'>) => storyLength.words(a),
  hostOf,
};

function article(over: Partial<Article>): Article {
  return fixtureArticle({
    url: 'https://example.com/a',
    title: 'A',
    source: 'Example',
    image: '',
    favicon: '',
    summary: '',
    published_at: '',
    edition: '2026-11-01',
    fetched_at: '',
    ...over,
  });
}

function candidate(over: Partial<Candidate> & { id?: number } = {}): Candidate {
  const { id = 1, ...rest } = over;
  return {
    article: article({ id, source_id: id, url: `https://example.com/${id}` }),
    liked: false,
    matches: [],
    read: false,
    coverage: 1,
    also: [],
    monthly: 100,
    followed_up: false,
    ...rest,
  };
}

const prefs = {
  briefing_story_count: 5,
  briefing_read_filter: 'unread' as const,
  briefing_length: 'medium' as const,
  briefing_style: 'bullets' as const,
};

const picks: Choice[] = [
  {
    candidate: candidate({
      id: 1,
      article: article({
        id: 1,
        title: 'Quake',
        summary: 'x'.repeat(400),
        source: 'BBC',
      }),
      matches: ['title: quake'],
      also: ['A', 'B', 'C', 'D', 'E', 'F'],
    }),
    category: 'widely_covered',
  },
  { candidate: candidate({ id: 2, read: true }), category: 'top_stories' },
];

const composer = new ComposerService({
  text: storyText,
  ai: () => fixtureAi(async () => ({ response: '' })),
  sections,
});

/** A model that answers with each of `answers` in turn, recording each call. */
function modelAnswering(...answers: (string | Error)[]) {
  const calls: [string, Record<string, unknown>][] = [];
  const queue = [...answers];
  const ai = fixtureAi(async (model, input) => {
    calls.push([model, input]);
    const next = queue.shift();
    if (next instanceof Error) {
      throw next;
    }
    return { response: next };
  });
  return { calls, ai };
}

const noWait = async () => undefined;

describe('systemPrompt', () => {
  it('names the sections in order with their guidance', () => {
    const text = composer.systemPrompt(picks, prefs);
    expect(text).toContain('1. Top stories (top_stories)');
    expect(text).toContain('2. Widely covered (widely_covered)');
    expect(text).not.toContain('Long reads');
  });

  it.each([
    ['short', 'under 300 words'],
    ['medium', 'under 600 words'],
    ['detailed', 'up to 1000 words'],
  ] as const)('asks for the %s length', (briefingLength, wording) => {
    expect(
      composer.systemPrompt(picks, {
        ...prefs,
        briefing_length: briefingLength,
      }),
    ).toContain(wording);
  });

  it.each([
    ['editorial', 'flowing prose'],
    ['bullets', 'starting with "• "'],
    ['headlines', 'just its headline'],
  ] as const)('asks for the %s style', (briefingStyle, wording) => {
    expect(
      composer.systemPrompt(picks, { ...prefs, briefing_style: briefingStyle }),
    ).toContain(wording);
  });

  it('asks for plain text only', () => {
    expect(composer.systemPrompt(picks, prefs)).toContain('no HTML');
  });

  it('asks for a heading written from the keywords', () => {
    const text = composer.systemPrompt(
      [{ candidate: candidate(), category: 'custom_1' }],
      { ...prefs, briefing_prompts: ['rust compilers'] },
    );
    expect(text).toContain(
      'A heading you write from these keywords: rust compilers',
    );
  });
});

describe('userPrompt', () => {
  const text = composer.userPrompt(picks, '2026-11-01');

  it('starts with the date', () => {
    expect(text.startsWith("Today's date: 2026-11-01")).toBe(true);
  });

  it('describes each story', () => {
    expect(text).toContain('TITLE: Quake');
    expect(text).toContain('FEED: BBC');
    expect(text).toContain('CATEGORY: widely_covered');
    expect(text).toContain('READ_STATUS: read');
    expect(text).toContain('MATCHES: title: quake');
  });

  it('cuts the excerpt to 300 characters', () => {
    expect(text).toContain(`EXCERPT: ${'x'.repeat(300)}\n`);
  });

  it('names at most five other sources', () => {
    expect(text).toContain('CLUSTER: Also covered by: A, B, C, D, E\n');
  });
});

describe('maxTokens', () => {
  it('grows with stories and sections', () => {
    expect(composer.maxTokens(picks)).toBe(1024 + 160 + 200);
  });

  it('stops at 4096', () => {
    expect(
      composer.maxTokens(Array.from({ length: 60 }, () => picks[0]!)),
    ).toBe(4096);
  });
});

describe('modelFor', () => {
  it('takes a model we offer', () => {
    expect(composer.modelFor(BRIEFING_MODELS[1])).toBe(BRIEFING_MODELS[1]);
  });

  it.each([null, undefined, '@cf/some/other'])('falls back for %s', (m) => {
    expect(composer.modelFor(m)).toBe(BRIEFING_MODEL);
  });
});

describe('writeBriefing', () => {
  it('sends the system and story prompts with the token budget', async () => {
    const { calls, ai } = modelAnswering('  A big day. ');
    const writer = new ComposerService({
      text: storyText,
      ai: () => ai,
      sections,
      wait: noWait,
    });
    expect(await writer.writeBriefing(picks, prefs, '2026-11-01')).toBe(
      'A big day.',
    );
    expect(calls).toEqual([
      [
        BRIEFING_MODEL,
        expect.objectContaining({ max_tokens: writer.maxTokens(picks) }),
      ],
    ]);
  });

  it('asks nothing when there are no stories', async () => {
    const { calls, ai } = modelAnswering('x');
    const writer = new ComposerService({
      text: storyText,
      ai: () => ai,
      sections,
      wait: noWait,
    });
    expect(await writer.writeBriefing([], prefs, '2026-11-01')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('gives no note when the model answers with nothing', async () => {
    const { ai } = modelAnswering('');
    const writer = new ComposerService({
      text: storyText,
      ai: () => ai,
      sections,
      wait: noWait,
    });
    expect(await writer.writeBriefing(picks, prefs, '2026-11-01')).toBeNull();
  });

  it('tries again after a failure, waiting longer each time', async () => {
    const waits: number[] = [];
    const { calls, ai } = modelAnswering(
      new Error('busy'),
      new Error('busy'),
      'Third time.',
    );
    const writer = new ComposerService({
      text: storyText,
      ai: () => ai,
      sections,
      wait: async (ms) => {
        waits.push(ms);
      },
    });
    expect(await writer.writeBriefing(picks, prefs, '2026-11-01')).toBe(
      'Third time.',
    );
    expect(calls).toHaveLength(3);
    expect(waits).toEqual([4000, 8000]);
  });

  it('gives up after three failures', async () => {
    const { calls, ai } = modelAnswering(
      new Error('a'),
      new Error('b'),
      new Error('c'),
    );
    const writer = new ComposerService({
      text: storyText,
      ai: () => ai,
      sections,
      wait: noWait,
    });
    expect(await writer.writeBriefing(picks, prefs, '2026-11-01')).toBeNull();
    expect(calls).toHaveLength(3);
  });

  it('counts a missing binding as a failed try, with the same waits', async () => {
    const waits: number[] = [];
    const writer = new ComposerService({
      text: storyText,
      ai: () => {
        throw new Error('Workers AI is not bound.');
      },
      sections,
      wait: async (ms) => {
        waits.push(ms);
      },
    });
    expect(await writer.writeBriefing(picks, prefs, '2026-11-01')).toBeNull();
    expect(waits).toEqual([4000, 8000]);
  });
});

describe('composeBriefing', () => {
  it('writes with the reader’s model and reports the tokens used', async () => {
    const calls: string[] = [];
    const ai = fixtureAi(async (model) => {
      calls.push(model);
      return { response: 'Note.', usage: { total_tokens: 321 } };
    });
    const writer = new ComposerService({
      text: storyText,
      ai: () => ai,
      sections,
      wait: noWait,
    });
    const out = await writer.composeBriefing(
      picks,
      { ...prefs, briefing_model: BRIEFING_MODELS[2] },
      '2026-11-01',
    );
    expect(out).toMatchObject({
      text: 'Note.',
      model: BRIEFING_MODELS[2],
      tokens: 321,
    });
    expect(calls).toEqual([BRIEFING_MODELS[2]]);
  });

  it('reports no tokens when the model does not say', async () => {
    const { ai } = modelAnswering('Note.');
    const writer = new ComposerService({
      text: storyText,
      ai: () => ai,
      sections,
      wait: noWait,
    });
    const out = await writer.composeBriefing(picks, prefs, '2026-11-01');
    expect(out.tokens).toBeNull();
  });
});

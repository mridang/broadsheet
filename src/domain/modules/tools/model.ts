/**
 * @packageDocumentation
 *
 * What the archive assistant may do with the archive: the tool definitions it is
 * offered, and the limits on what one tool returns. Each tool reads the person's
 * own stories, so the definitions say what to ask and the limits keep a result
 * small enough for the model to read.
 */

/** Most stories one search returns. */
export const MAX_RESULTS = 20;

/** Characters of a story's text `get_story` returns. */
export const STORY_LENGTH = 8000;

/** A day as the tools take one. */
export const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** A JSON Schema property: a string, with a description. */
const text = (description: string) => ({ type: 'string', description });

/** A JSON Schema property: a whole number, with a description. */
const whole = (description: string) => ({ type: 'integer', description });

/** Every tool the assistant is offered. */
export const ASSISTANT_TOOLS: readonly ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'search_stories',
      description:
        "Full-text search of the reader's archive: stories from the feeds they follow, their saves and their reads. Returns matching stories with ids, dates and excerpts.",
      parameters: {
        type: 'object',
        properties: {
          query: text('Words to look for in titles, summaries and text.'),
          since: text('Only stories from this day on (YYYY-MM-DD).'),
          until: text('Only stories up to this day (YYYY-MM-DD).'),
          source: text('Only stories whose source name or address holds this.'),
          limit: whole(`How many stories (default 8, at most ${MAX_RESULTS}).`),
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_saved_stories',
      description:
        'Search the stories the reader saved, newest save first, optionally only those with one of their tags.',
      parameters: {
        type: 'object',
        properties: {
          query: text('Words to look for; leave out to list saves.'),
          tag: text('Only saves the reader tagged with this.'),
          limit: whole(
            `How many stories (default 10, at most ${MAX_RESULTS}).`,
          ),
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'saved_summary',
      description:
        "An overview of the reader's saves: how many, their tags, the sources they save most and their newest saves. Use before searching saves.",
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_shared_stories',
      description:
        'Search the stories readers shared, with who shared each and their comment. Use to find what other people are recommending or discussing.',
      parameters: {
        type: 'object',
        properties: {
          query: text(
            'Words to look for; leave out to list the newest shares.',
          ),
          limit: whole(
            `How many stories (default 10, at most ${MAX_RESULTS}).`,
          ),
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'recent_reads',
      description:
        'The stories the reader opened recently, newest first. Use for questions about what they read lately.',
      parameters: {
        type: 'object',
        properties: {
          days: whole('How many days back (default 7, at most 90).'),
          limit: whole(
            `How many stories (default 10, at most ${MAX_RESULTS}).`,
          ),
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_story',
      description:
        'The full text of one story by its id, when an excerpt is not enough.',
      parameters: {
        type: 'object',
        properties: { id: whole('The story id from a search.') },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'archive_summary',
      description:
        "An overview of the reader's archive: how many feeds, stories, saves and reads, their most-read sources and most-used tags.",
      parameters: { type: 'object', properties: {} },
    },
  },
];

/** A tool the assistant may call, as Workers AI describes one. */
export interface ToolDefinition {
  readonly type: 'function';
  readonly function: {
    readonly name: string;
    readonly description: string;
    readonly parameters: {
      readonly type: 'object';
      readonly properties: Readonly<Record<string, unknown>>;
      readonly required?: readonly string[];
    };
  };
}

/** A call the model asked for: the tool's name and its arguments. */
export interface ToolCall {
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}
